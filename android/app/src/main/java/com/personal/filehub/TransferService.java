package com.personal.filehub;
import android.app.*;
import android.content.*;
import android.os.*;
import android.net.wifi.WifiManager;
import android.security.keystore.*;
import javax.net.ssl.*;
import javax.security.auth.x500.X500Principal;
import java.math.BigInteger;
import java.net.Socket;
import java.security.*;
import java.security.cert.X509Certificate;
import java.security.spec.ECGenParameterSpec;
import java.util.*;
import java.util.concurrent.*;
public final class TransferService extends Service {
 public static volatile TransferEngine engine;
 public static volatile AutoSendManager autoSend;
 public static volatile String error="";
 public static volatile boolean starting;
 private WifiManager.MulticastLock multicast;
 private volatile TransferEngine owned;
 private AutoSendManager ownedWatcher;
 private volatile boolean destroyed;
 private final ExecutorService worker=Executors.newSingleThreadExecutor();
 @Override public void onCreate(){super.onCreate();starting=true;NotificationManager manager=getSystemService(NotificationManager.class);manager.createNotificationChannel(new NotificationChannel("transfers-v1","Local file transfers",NotificationManager.IMPORTANCE_LOW));
  Intent open=new Intent(this,MainActivity.class);PendingIntent pi=PendingIntent.getActivity(this,0,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  Intent stop=new Intent(this,TransferService.class).setAction("stop");PendingIntent si=PendingIntent.getService(this,1,stop,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  Notification notification=new Notification.Builder(this,"transfers-v1").setSmallIcon(android.R.drawable.stat_sys_upload).setContentTitle("File Hub transfers enabled").setContentText("Local transfers and configured folder watching are available. Tap to open.").setContentIntent(pi).addAction(new Notification.Action.Builder(null,"Turn off",si).build()).setOngoing(true).build();
  startForeground(1,notification);error="";
  worker.execute(()->{try{
   KeyStore keys=KeyStore.getInstance("AndroidKeyStore");keys.load(null);String alias="file-hub.tls.v1";
   if(!keys.containsAlias(alias)){KeyPairGenerator g=KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC,"AndroidKeyStore");g.initialize(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_SIGN|KeyProperties.PURPOSE_VERIFY).setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1")).setDigests(KeyProperties.DIGEST_NONE,KeyProperties.DIGEST_SHA256,KeyProperties.DIGEST_SHA384,KeyProperties.DIGEST_SHA512).setCertificateSubject(new X500Principal("CN=File Hub")).setCertificateSerialNumber(BigInteger.ONE).setCertificateNotBefore(new Date(System.currentTimeMillis()-86400000L)).setCertificateNotAfter(new Date(System.currentTimeMillis()+10L*365*86400000)).build());g.generateKeyPair();}
   PrivateKey key=(PrivateKey)keys.getKey(alias,null);X509Certificate cert=(X509Certificate)keys.getCertificate(alias);
   X509ExtendedKeyManager km=new X509ExtendedKeyManager(){public String[] getClientAliases(String t,Principal[] i){return t.equals("EC")?new String[]{alias}:null;}public String chooseClientAlias(String[] t,Principal[] i,Socket s){for(String a:t)if(a.equals("EC"))return alias;return null;}public String[] getServerAliases(String t,Principal[] i){return t.equals("EC")?new String[]{alias}:null;}public String chooseServerAlias(String t,Principal[] i,Socket s){return t.equals("EC")?alias:null;}public X509Certificate[] getCertificateChain(String a){return new X509Certificate[]{cert};}public PrivateKey getPrivateKey(String a){return key;}public String chooseEngineClientAlias(String[] t,Principal[] i,SSLEngine e){return chooseClientAlias(t,i,null);}public String chooseEngineServerAlias(String t,Principal[] i,SSLEngine e){return chooseServerAlias(t,i,null);}};
   // Self-signed certificates are authenticated by the engine's persisted SHA-256 pins and two-sided code comparison.
   X509TrustManager trust=new X509TrustManager(){public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}public void checkClientTrusted(X509Certificate[] c,String a)throws java.security.cert.CertificateException{validateSelfSigned(c);}public void checkServerTrusted(X509Certificate[] c,String a)throws java.security.cert.CertificateException{validateSelfSigned(c);}};
   SSLContext tls=SSLContext.getInstance("TLS");tls.init(new KeyManager[]{km},new TrustManager[]{trust},new SecureRandom());
   TransferEngine next=new TransferEngine(tls,TransferEngine.hash(cert.getEncoded()),Build.MODEL,new AndroidStore(this));
   WifiManager wifi=(WifiManager)getApplicationContext().getSystemService(WIFI_SERVICE);if(wifi!=null){multicast=wifi.createMulticastLock("filehub-discovery-v1");multicast.setReferenceCounted(false);multicast.acquire();}
   if(destroyed){next.close();return;}next.enable(true);owned=next;if(destroyed){next.close();return;}engine=next;try{ownedWatcher=new AutoSendManager(this,next);if(destroyed){ownedWatcher.close();next.close();return;}autoSend=ownedWatcher;}catch(Exception e){error="Transfers work, but automatic sending is unavailable. Check phone storage.";}starting=false;
  }catch(Exception e){starting=false;error=e.getMessage()==null?"Cannot start transfers.":e.getMessage();stopSelf();}});
 }
 private static void validateSelfSigned(X509Certificate[] chain)throws java.security.cert.CertificateException {
  try {if(chain==null||chain.length!=1)throw new GeneralSecurityException("One self-signed device certificate required.");X509Certificate cert=chain[0];cert.checkValidity();cert.verify(cert.getPublicKey());String alg=cert.getSigAlgName().toUpperCase(Locale.ROOT);if(!(alg.contains("SHA256")||alg.contains("SHA384")||alg.contains("SHA512")))throw new GeneralSecurityException("Weak certificate signature.");PublicKey key=cert.getPublicKey();boolean strong=key instanceof java.security.interfaces.ECPublicKey&&((java.security.interfaces.ECPublicKey)key).getParams().getCurve().getField().getFieldSize()>=256||key instanceof java.security.interfaces.RSAPublicKey&&((java.security.interfaces.RSAPublicKey)key).getModulus().bitLength()>=2048;if(!strong)throw new GeneralSecurityException("Weak device key.");
  }catch(Exception e){throw new java.security.cert.CertificateException("Invalid device certificate.",e);}
 }
 @Override public int onStartCommand(Intent intent,int flags,int startId){if(intent!=null&&"stop".equals(intent.getAction()))stopSelf();return START_NOT_STICKY;}
 @Override public IBinder onBind(Intent intent){return null;}
 @Override public void onTimeout(int startId,int fgsType){stopSelf();}
 @Override public void onDestroy(){destroyed=true;starting=false;if(autoSend==ownedWatcher)autoSend=null;if(ownedWatcher!=null)ownedWatcher.close();worker.execute(()->{TransferEngine old=owned;if(engine==old)engine=null;if(old!=null)old.close();if(multicast!=null&&multicast.isHeld())multicast.release();});worker.shutdown();super.onDestroy();}
}

import com.personal.filehub.TransferEngine;
import org.json.*;
import javax.net.ssl.*;
import java.security.*;
import java.security.cert.*;
import java.security.spec.*;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.*;
public final class InteropHarness {
 public static void main(String[] args)throws Exception{
  File root=new File(args[0]).getCanonicalFile(), receive=new File(root,"received");receive.mkdirs();
  byte[] encoded=Base64.getMimeDecoder().decode(Files.readString(new File(root,"key.pem").toPath()).replaceAll("-----[^-]+-----", ""));PrivateKey key=KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(encoded));X509Certificate cert=(X509Certificate)CertificateFactory.getInstance("X.509").generateCertificate(new FileInputStream(new File(root,"cert.pem")));
  X509KeyManager km=new X509KeyManager(){public String[] getClientAliases(String t,Principal[] i){return new String[]{"identity"};} public String chooseClientAlias(String[] t,Principal[] i,Socket s){return "identity";}public String[] getServerAliases(String t,Principal[] i){return new String[]{"identity"};}public String chooseServerAlias(String t,Principal[] i,Socket s){return t.equals("EC")?"identity":null;}public X509Certificate[] getCertificateChain(String a){return new X509Certificate[]{cert};}public PrivateKey getPrivateKey(String a){return key;}};
  X509TrustManager tm=new X509TrustManager(){public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}public void checkClientTrusted(X509Certificate[] c,String a){}public void checkServerTrusted(X509Certificate[] c,String a){}};
  SSLContext tls=SSLContext.getInstance("TLS");tls.init(new KeyManager[]{km},new TrustManager[]{tm},new SecureRandom());
  TransferEngine.Store store=new TransferEngine.Store(){
   public String read()throws Exception{File f=new File(root,"state.json");return f.exists()?Files.readString(f.toPath()):null;}
   public void write(String value)throws Exception{Files.writeString(new File(root,"state.json").toPath(),value);}
   public File temporary(String id)throws Exception{return new File(root,"stage-"+id);}
   public String destination(){return receive.getAbsolutePath();}
   public void checkSpace(long size)throws Exception{if(receive.getUsableSpace()<size+1024*1024)throw new IOException("No space.");}
   public String save(File verified,String name,String sha,long size,String destination,java.util.function.BooleanSupplier cancelled)throws Exception{File target=new File(receive,TransferEngine.filename(name));Files.createLink(target.toPath(),verified.toPath());return target.getAbsolutePath();}
  };
  TransferEngine engine=new TransferEngine(tls,TransferEngine.hash(cert.getEncoded()),"Java companion",store);engine.enable(false);System.out.println(new JSONObject().put("ready",true));System.out.flush();
  BufferedReader input=new BufferedReader(new InputStreamReader(System.in));String line;while((line=input.readLine())!=null){JSONObject cmd=new JSONObject(line),result=new JSONObject();String method=cmd.getString("method");try{
   if(method.equals("state"))result=engine.state();
   else if(method.equals("connect"))engine.connect(cmd.getString("address"));
   else if(method.equals("connectQr"))engine.connectQr(cmd.getString("payload"));
   else if(method.equals("pair"))engine.pair(cmd.getString("fingerprint"));
   else if(method.equals("confirm"))engine.confirmPair(cmd.getString("id"),cmd.getBoolean("accept"));
   else if(method.equals("approve"))engine.approve(cmd.getString("id"),cmd.getBoolean("accept"));
   else if(method.equals("text"))result.put("job",engine.sendText(cmd.getString("fingerprint"),cmd.getString("text")));
   else if(method.equals("files")){List<File> files=new ArrayList<>();JSONArray list=cmd.getJSONArray("files");for(int i=0;i<list.length();i++)files.add(new File(list.getString(i)));result.put("job",engine.sendFiles(cmd.getString("fingerprint"),files));}
   else if(method.equals("watchFile"))result.put("job",engine.sendWatchedFile(cmd.getString("fingerprint"),new File(cmd.getString("file")),cmd.getString("watchId")));
   else if(method.equals("cancel"))engine.cancel(cmd.getString("id"));
   else if(method.equals("stop")){engine.close();System.out.println(new JSONObject().put("result",true));System.out.flush();break;}
   else throw new IOException("Unknown test command.");
   System.out.println(new JSONObject().put("result",result));
  }catch(Exception e){System.out.println(new JSONObject().put("error",e.toString()));}System.out.flush();}
  engine.close();
 }
}

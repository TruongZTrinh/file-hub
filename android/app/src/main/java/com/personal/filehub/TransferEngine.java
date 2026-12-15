package com.personal.filehub;

import org.json.*;
import javax.net.ssl.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;

/** Same v1 protocol as the desktop transport. No Android classes: JVM interop tests run this exact engine. */
public final class TransferEngine implements Closeable {
 public interface Store {
  String read() throws Exception;
  void write(String value) throws Exception;
  File temporary(String id) throws Exception;
  String destination();
  void checkSpace(long bytes) throws Exception;
  String save(File verified,String name,String sha,long size,String destination,java.util.function.BooleanSupplier cancelled) throws Exception;
 }
 public static final long MAX_FILE=8L*1024*1024*1024, MAX_TOTAL=20L*1024*1024*1024;
 public static final String GROUP="239.255.83.74";
 public static final int DISCOVERY_PORT=53374;
 private final SSLContext tls;
 private final Store store;
 private final String fingerprint,name;
 private final ConcurrentHashMap<String,JSONObject> peers=new ConcurrentHashMap<>(),nearby=new ConcurrentHashMap<>();
 private final ConcurrentHashMap<String,Pair> pairs=new ConcurrentHashMap<>();
 private final ConcurrentHashMap<String,Job> jobs=new ConcurrentHashMap<>();
 private final CopyOnWriteArrayList<Job> history=new CopyOnWriteArrayList<>();
 private final ConcurrentHashMap<String,long[]> rates=new ConcurrentHashMap<>();
 private final Set<Socket> connections=ConcurrentHashMap.newKeySet();
 private volatile SSLServerSocket server;
 private volatile MulticastSocket udp;
 private volatile String notice="Transfers are off.";
 private final ThreadPoolExecutor workers=new ThreadPoolExecutor(8,8,30,TimeUnit.SECONDS,new ArrayBlockingQueue<>(24));
 private final ExecutorService senders=Executors.newFixedThreadPool(5);
 private final ScheduledExecutorService timer=Executors.newSingleThreadScheduledExecutor();
 private static class Pair {String id,nonce,challenge,code;JSONObject device;boolean outgoing;volatile boolean confirmed;long expires;}
 private static class Job {
  String id,peer,fp,watchId;JSONObject offer,device;boolean incoming;long date,total;volatile long bytes,expires;
  volatile String status="waiting",error="";volatile boolean cancelled,busy;final Set<Socket> sockets=ConcurrentHashMap.newKeySet();
  final List<String> saved=new CopyOnWriteArrayList<>();final Set<Integer> received=ConcurrentHashMap.newKeySet();
  volatile int acknowledged;List<File> sources=new ArrayList<>();File stage;String remoteId,destination;
 }
 public TransferEngine(SSLContext tls,String fingerprint,String name,Store store)throws Exception{
  this.tls=tls;this.fingerprint=fingerprint;this.name=cleanName(name);this.store=store;
  String text=store.read();if(text!=null&&!text.isEmpty()){
   if(text.length()>16*1024*1024)throw new IOException("Transfer history is too large.");JSONObject state=new JSONObject(text);if(state.getInt("version")!=1)throw new IOException("Unsupported transfer history.");
   JSONArray ps=state.optJSONArray("peers");if(ps!=null)for(int i=0;i<Math.min(100,ps.length());i++){JSONObject d=validDevice(ps.getJSONObject(i),null);peers.put(d.getString("fingerprint"),d);}
   JSONArray hs=state.optJSONArray("history");if(hs!=null)for(int i=0;i<Math.min(100,hs.length());i++){JSONObject old=hs.getJSONObject(i);Job j=new Job();j.id=old.getString("id");j.peer=old.getString("peer");j.incoming=old.getString("direction").equals("in");j.offer=validOffer(old.getJSONObject("offer"));j.date=old.getLong("date");j.bytes=old.optLong("bytes");j.total=old.optLong("total");j.status=old.optString("status","error");j.error=old.optString("error","");if(active(j)){j.status="error";j.error="Interrupted. Choose the files again to retry.";}history.add(j);jobs.put(j.id,j);}
  }
 }
 private static String cleanName(String n){String s=n.replaceAll("[\\x00-\\x1f\\x7f]","").trim();return s.isEmpty()?"Android device":s.substring(0,Math.min(60,s.length()));}
 public static String hash(byte[] bytes)throws Exception{return hex(MessageDigest.getInstance("SHA-256").digest(bytes));}
 private static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte x:b)s.append(String.format(Locale.ROOT,"%02x",x&255));return s.toString();}
 private static String fp(String s)throws Exception{if(s==null||!s.matches("[a-f0-9]{64}"))throw new IOException("Invalid device identity.");return s;}
 public static String lan(String h)throws Exception{
  if(h==null||!h.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}"))throw new IOException("Use a private IPv4 address.");String[] p=h.split("\\.");int[] b=new int[4];for(int i=0;i<4;i++){b[i]=Integer.parseInt(p[i]);if(b[i]>255)throw new IOException("Invalid IPv4 address.");}
  if(!(b[0]==10||b[0]==127||(b[0]==172&&b[1]>=16&&b[1]<=31)||(b[0]==192&&b[1]==168)||(b[0]==169&&b[1]==254)))throw new IOException("Only private LAN addresses are allowed.");return h;
 }
 public static String filename(String n)throws Exception{
  if(n==null||n.isEmpty()||n.getBytes(StandardCharsets.UTF_8).length>180||n.matches(".*[<>:\"/\\\\|?*\\x00-\\x1f\\x7f].*")||n.endsWith(".")||n.endsWith(" ")||n.equals(".")||n.equals("..")||n.toLowerCase(Locale.ROOT).matches("^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\\..*)?$")||n.startsWith(".filehub-"))throw new IOException("Unsupported filename. Rename it before sending.");return n;
 }
 public static JSONObject validOffer(JSONObject o)throws Exception{
  JSONArray fs=o.getJSONArray("files");if(fs.length()>100)throw new IOException("At most 100 files.");String text=o.has("text")?o.getString("text"):null;
  if((fs.length()==0&&(text==null||text.trim().isEmpty()))||(fs.length()>0&&text!=null)||(text!=null&&text.getBytes(StandardCharsets.UTF_8).length>32768))throw new IOException("Send files or up to 32 KiB of text.");
  long total=0;Set<String> names=new HashSet<>();JSONArray safe=new JSONArray();for(int i=0;i<fs.length();i++){JSONObject f=fs.getJSONObject(i);String n=filename(f.getString("name"));long size=f.getLong("size");if(f.getDouble("size")!=size||size<0||size>MAX_FILE||!f.getString("sha256").matches("[a-f0-9]{64}")||!names.add(n.toLowerCase(Locale.ROOT)))throw new IOException("Invalid or duplicate file metadata.");total+=size;safe.put(new JSONObject().put("name",n).put("size",size).put("sha256",f.getString("sha256")));}
  if(total>MAX_TOTAL)throw new IOException("Batch exceeds 20 GiB.");JSONObject result=new JSONObject().put("files",safe);if(text!=null)result.put("text",text);if(o.has("watchId")){Object watched=o.get("watchId");if(!(watched instanceof String)||fs.length()!=1||!((String)watched).matches("[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}"))throw new IOException("Invalid watched-folder transfer.");result.put("watchId",watched);}return result;
 }
 private static JSONObject validDevice(JSONObject d,String host)throws Exception{
  int port=d.getInt("port");String n=d.getString("name");if(port<1024||port>65535||n.trim().isEmpty()||n.length()>60||n.matches(".*[\\x00-\\x1f\\x7f].*"))throw new IOException("Invalid device announcement.");return new JSONObject().put("name",n).put("fingerprint",fp(d.getString("fingerprint"))).put("host",lan(host==null?d.getString("host"):host)).put("port",port).put("seenAt",System.currentTimeMillis());
 }
 public static String pairCode(String a,String b,String nonce,String challenge)throws Exception{
  fp(a);fp(b);if(!nonce.matches("[a-f0-9]{32}")||!challenge.matches("[a-f0-9]{32}"))throw new IOException("Invalid pairing nonce.");String[] sorted={a,b};Arrays.sort(sorted);String h=hash(("filehub-pair-v1\n"+sorted[0]+"\n"+sorted[1]+"\n"+nonce+"\n"+challenge).getBytes(StandardCharsets.UTF_8)).substring(0,12).toUpperCase(Locale.ROOT);return h.substring(0,4)+" "+h.substring(4,8)+" "+h.substring(8,12);
 }
 private JSONObject self()throws Exception{return new JSONObject().put("name",name).put("fingerprint",fingerprint).put("host","127.0.0.1").put("port",server==null?53375:server.getLocalPort());}
 private static boolean active(Job j){return j.status.equals("waiting")||j.status.equals("ready")||j.status.equals("transferring");}
 private static String message(Throwable e){String m=e.getMessage();if(m==null)m="Transfer failed.";return m.substring(0,Math.min(220,m.length()));}
 private JSONObject jobJSON(Job j,boolean disk)throws Exception{
  JSONObject payload=j.offer==null?new JSONObject().put("files",new JSONArray()):j.offer;
  if(disk&&payload.has("text"))payload=new JSONObject().put("files",new JSONArray()).put("text","[Text not retained in history]");
  JSONObject o=new JSONObject().put("id",j.id).put("peer",j.peer).put("direction",j.incoming?"in":"out").put("offer",payload).put("status",j.status).put("bytes",j.bytes).put("total",j.total).put("date",j.date).put("error",j.error).put("saved",new JSONArray(j.saved));
  return o;
 }
 private synchronized void persist()throws Exception{
  JSONArray ps=new JSONArray(),hs=new JSONArray();for(JSONObject p:peers.values())ps.put(p);for(Job j:history){if(j.offer==null)continue;hs.put(jobJSON(j,true));if(hs.length()>=100)break;}store.write(new JSONObject().put("version",1).put("peers",ps).put("history",hs).toString());
 }
 public JSONObject state()throws Exception{
  JSONArray ns=new JSONArray(),ps=new JSONArray(),prs=new JSONArray(),hs=new JSONArray(),addresses=new JSONArray();long now=System.currentTimeMillis();for(JSONObject d:nearby.values())if(now-d.optLong("seenAt")<20000)ns.put(d);for(JSONObject d:peers.values())ps.put(d);
  for(Pair p:pairs.values())if(p.expires>now)prs.put(new JSONObject().put("id",p.id).put("device",p.device).put("code",p.code).put("direction",p.outgoing?"out":"in").put("approved",p.confirmed));
  for(Job j:history){hs.put(jobJSON(j,false));if(hs.length()>=100)break;}
  Enumeration<NetworkInterface> all=NetworkInterface.getNetworkInterfaces();if(all!=null)while(all.hasMoreElements()){NetworkInterface n=all.nextElement();if(!n.isUp()||n.isLoopback())continue;Enumeration<InetAddress> ips=n.getInetAddresses();while(ips.hasMoreElements()){InetAddress ip=ips.nextElement();if(ip instanceof Inet4Address)addresses.put(ip.getHostAddress()+":"+(server==null?53375:server.getLocalPort()));}}
  return new JSONObject().put("enabled",server!=null).put("device",self()).put("addresses",addresses).put("destination",store.destination()).put("nearby",ns).put("peers",ps).put("pairs",prs).put("jobs",hs).put("notice",notice);
 }
 public synchronized void enable(boolean discovery)throws Exception{
  if(server!=null)return;SSLServerSocket s=(SSLServerSocket)tls.getServerSocketFactory().createServerSocket(0,24,InetAddress.getByName("0.0.0.0"));s.setEnabledProtocols(new String[]{"TLSv1.2"});s.setWantClientAuth(true);server=s;notice="Ready on this LAN. Compare pairing codes on both devices.";
  Thread accept=new Thread(()->{while(server==s&&!s.isClosed()){try{SSLSocket client=(SSLSocket)s.accept();client.setSoTimeout(10000);connections.add(client);try{workers.execute(()->serve(client));}catch(RejectedExecutionException e){connections.remove(client);client.close();}}catch(Exception ignored){if(!s.isClosed())notice="LAN listener interrupted. Turn transfers off and on.";}}},"filehub-listener");accept.setDaemon(true);accept.start();
  if(discovery)startDiscovery();timer.scheduleWithFixedDelay(()->{announce(false);expire();},4,4,TimeUnit.SECONDS);
 }
 private void startDiscovery(){try{MulticastSocket m=new MulticastSocket(null);m.setReuseAddress(true);m.bind(new InetSocketAddress(DISCOVERY_PORT));m.setTimeToLive(1);m.joinGroup(InetAddress.getByName(GROUP));udp=m;Thread receiver=new Thread(()->{while(udp==m&&!m.isClosed()){try{byte[] b=new byte[1025];DatagramPacket packet=new DatagramPacket(b,b.length);m.receive(packet);if(packet.getLength()>1024)continue;JSONObject msg=new JSONObject(new String(packet.getData(),0,packet.getLength(),StandardCharsets.UTF_8));if(!msg.optString("protocol").equals("filehub/1"))continue;JSONObject d=validDevice(msg.getJSONObject("device"),packet.getAddress().getHostAddress());String id=d.getString("fingerprint");if(id.equals(fingerprint))continue;if(nearby.size()<100||nearby.containsKey(id))nearby.put(id,d);if(msg.optBoolean("probe"))announce(false);}catch(Exception ignored){}}},"filehub-discovery");receiver.setDaemon(true);receiver.start();announce(true);}catch(Exception e){notice="Discovery unavailable. Connect using the other device's address.";}}
 public void discover(){announce(true);}
 private void announce(boolean probe){MulticastSocket m=udp;if(m==null||m.isClosed())return;try{byte[] b=new JSONObject().put("protocol","filehub/1").put("device",self()).put("probe",probe).toString().getBytes(StandardCharsets.UTF_8);m.send(new DatagramPacket(b,b.length,InetAddress.getByName(GROUP),DISCOVERY_PORT));}catch(Exception ignored){}}
 private void expire(){long now=System.currentTimeMillis();for(Pair p:pairs.values())if(p.expires<now)pairs.remove(p.id);for(Job j:history)if(j.incoming&&active(j)&&j.expires<now){j.status="error";j.error="Transfer timed out. Send again to retry.";abort(j);cleanup(j);}for(String k:nearby.keySet())if(now-nearby.get(k).optLong("seenAt")>20000)nearby.remove(k);}
 private SSLSocket socket(JSONObject d,boolean pin,Job job)throws Exception{
  String host=lan(d.getString("host"));int port=d.getInt("port");SSLSocket s=(SSLSocket)tls.getSocketFactory().createSocket();if(job!=null)job.sockets.add(s);try{s.connect(new InetSocketAddress(host,port),10000);s.setSoTimeout(120000);s.setEnabledProtocols(new String[]{"TLSv1.2"});s.startHandshake();String actual=hash(s.getSession().getPeerCertificates()[0].getEncoded());if(pin&&!actual.equals(d.getString("fingerprint")))throw new IOException("Device certificate changed. Forget and pair again.");if(job!=null&&job.cancelled)throw new IOException("Cancelled.");return s;}catch(Exception e){s.close();if(job!=null)job.sockets.remove(s);throw e;}
 }
 private static class HTTP {String first;Map<String,String> headers=new HashMap<>();long length;InputStream input;}
 private static String line(InputStream in,int max)throws Exception{ByteArrayOutputStream b=new ByteArrayOutputStream();int x;while((x=in.read())!=-1){if(x=='\n'){byte[] bytes=b.toByteArray();if(bytes.length==0||bytes[bytes.length-1]!='\r')throw new IOException("Invalid HTTP line.");return new String(bytes,0,bytes.length-1,StandardCharsets.US_ASCII);}b.write(x);if(b.size()>max)throw new IOException("HTTP header too large.");}throw new EOFException("Connection closed.");}
 private static HTTP headers(InputStream input)throws Exception{HTTP h=new HTTP();h.input=input;h.first=line(input,2048);int total=h.first.length();for(int i=0;i<60;i++){String l=line(input,4096);total+=l.length();if(total>16384)throw new IOException("Headers too large.");if(l.isEmpty()){if(h.headers.containsKey("transfer-encoding"))throw new IOException("Chunked uploads are unsupported.");String n=h.headers.getOrDefault("content-length","0");if(!n.matches("[0-9]{1,12}"))throw new IOException("Invalid content length.");h.length=Long.parseLong(n);return h;}int colon=l.indexOf(':');if(colon<1)throw new IOException("Invalid header.");String key=l.substring(0,colon).toLowerCase(Locale.ROOT);if(h.headers.put(key,l.substring(colon+1).trim())!=null)throw new IOException("Duplicate HTTP header.");}throw new IOException("Too many headers.");}
 private static JSONObject readJSON(HTTP h)throws Exception{if(h.length>65536)throw new IOException("JSON body too large.");byte[] b=new byte[(int)h.length];int pos=0;while(pos<b.length){int n=h.input.read(b,pos,b.length-pos);if(n<0)throw new EOFException();pos+=n;}return new JSONObject(new String(b,StandardCharsets.UTF_8));}
 private JSONObject request(JSONObject d,String route,JSONObject body,Job job,File file,long size)throws Exception{
  SSLSocket s=socket(d,true,job);try{BufferedOutputStream out=new BufferedOutputStream(s.getOutputStream());byte[] data=body==null?new byte[0]:body.toString().getBytes(StandardCharsets.UTF_8);long length=file==null?data.length:size;
   String method=file!=null?"PUT":body!=null?"POST":"GET";String head=method+" /v1"+route+" HTTP/1.1\r\nHost: "+d.getString("host")+"\r\nConnection: close\r\nContent-Type: "+(file!=null?"application/octet-stream":"application/json")+"\r\nContent-Length: "+length+"\r\n\r\n";out.write(head.getBytes(StandardCharsets.US_ASCII));
   if(file!=null){if(!file.isFile()||!file.getCanonicalPath().equals(file.getAbsolutePath())||file.length()!=size)throw new IOException("Selected file changed.");try(InputStream in=new FileInputStream(file)){byte[] b=new byte[65536];long sent=0;int n;while((n=in.read(b))!=-1){if(job.cancelled)throw new IOException("Cancelled.");sent+=n;if(sent>size)throw new IOException("File size changed.");out.write(b,0,n);job.bytes+=n;}if(sent!=size)throw new IOException("File size changed.");}}
   else out.write(data);out.flush();HTTP res=headers(new BufferedInputStream(s.getInputStream()));JSONObject result=readJSON(res);if(!res.first.matches("HTTP/1\\.[01] 200 .*"))throw new IOException(result.optString("error","Remote operation failed."));return result;
  }finally{if(job!=null)job.sockets.remove(s);s.close();}
 }
 public void connect(String address)throws Exception{
  connect(address,null);
 }
 private void connect(String address,String expected)throws Exception{
  if(server==null)throw new IOException("Enable transfers first.");if(!address.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}:[0-9]{4,5}"))throw new IOException("Enter a local IPv4 address and port.");String[] bits=address.split(":");JSONObject d=validDevice(new JSONObject().put("name","Unverified").put("fingerprint",expected==null?String.join("",Collections.nCopies(64,"0")):fp(expected)).put("host",bits[0]).put("port",Integer.parseInt(bits[1])),null);SSLSocket s=socket(d,expected!=null,null);String actual;try{actual=hash(s.getSession().getPeerCertificates()[0].getEncoded());}finally{s.close();}d.put("fingerprint",actual);JSONObject hello=validDevice(request(d,"/hello",null,null,null,0),bits[0]);if(!actual.equals(hello.getString("fingerprint")))throw new IOException("Identity mismatch.");nearby.put(actual,hello);if(peers.containsKey(actual)){peers.put(actual,hello);persist();}
 }
 public void connectQr(String payload)throws Exception{
  PairingQr qr=PairingQr.parse(payload,System.currentTimeMillis());
  if(qr.fingerprint.equals(fingerprint))throw new IOException("Scan the QR code on the other device.");
  connect(qr.address,qr.fingerprint);
  if(qr.expires<=System.currentTimeMillis())throw new IOException("Pairing QR code expired. Show a new code.");
  if(peers.containsKey(qr.fingerprint)){notice="Already paired. Ready to send.";return;}
  for(Pair p:pairs.values())if(p.device.getString("fingerprint").equals(qr.fingerprint))throw new IOException("Review the existing pairing request first.");
  pair(qr.fingerprint);
  notice="Compare the pairing codes on both devices to finish.";
 }
 public void pair(String id)throws Exception{fp(id);if(server==null)throw new IOException("Enable transfers first.");JSONObject d=nearby.get(id);if(d==null)throw new IOException("Device is no longer visible.");if(pairs.size()>=8)throw new IOException("Finish existing pairing requests first.");byte[] random=new byte[16];new SecureRandom().nextBytes(random);String nonce=hex(random);JSONObject response=request(d,"/pair/request",new JSONObject().put("device",self()).put("nonce",nonce),null,null,0);Pair p=new Pair();p.id=response.getString("id");if(!p.id.matches("[a-f0-9-]{36}"))throw new IOException("Invalid pairing response.");p.nonce=nonce;p.challenge=response.getString("challenge");p.device=d;p.code=pairCode(fingerprint,id,nonce,p.challenge);p.outgoing=true;p.expires=System.currentTimeMillis()+120000;pairs.put(p.id,p);}
 public void confirmPair(String id,boolean yes)throws Exception{Pair p=pairs.get(id);if(p==null||p.expires<System.currentTimeMillis())throw new IOException("Pairing expired.");if(!yes){pairs.remove(id);return;}p.confirmed=true;if(!p.outgoing)return;while(p.expires>System.currentTimeMillis()&&pairs.containsKey(id)){JSONObject result=request(p.device,"/pair/finish",new JSONObject().put("id",id),null,null,0);if(result.optBoolean("accepted")){if(peers.size()>=100&&!peers.containsKey(p.device.getString("fingerprint")))throw new IOException("Trusted device limit reached.");peers.put(p.device.getString("fingerprint"),p.device);persist();pairs.remove(id);return;}Thread.sleep(750);}throw new IOException("Pairing expired or rejected.");}
 public void forget(String id)throws Exception{fp(id);peers.remove(id);for(Pair p:pairs.values())if(p.device.optString("fingerprint").equals(id))pairs.remove(p.id);for(Job j:history)if(id.equals(j.fp)&&active(j))cancel(j.id);persist();}
 private JSONObject peer(String id)throws Exception{fp(id);JSONObject p=peers.get(id);if(p==null)throw new IOException("Pair with this device first.");JSONObject fresh=nearby.get(id);if(fresh!=null)p=new JSONObject(p.toString()).put("host",fresh.getString("host")).put("port",fresh.getInt("port"));return p;}
 private synchronized void add(Job j)throws Exception{int n=0;for(Job x:history)if(active(x))n++;if(n>=5)throw new IOException("At most five pending transfers.");history.add(0,j);jobs.put(j.id,j);while(history.size()>100){Job old=history.remove(history.size()-1);if(!active(old))jobs.remove(old.id);}}
 private Job outgoing(String id)throws Exception{JSONObject d=peer(id);Job j=new Job();j.id=UUID.randomUUID().toString();j.fp=id;j.peer=d.getString("name");j.device=d;j.date=System.currentTimeMillis();add(j);return j;}
 public String sendFiles(String id,List<File> files)throws Exception{
  return sendFiles(id,files,null);
 }
 public boolean isPaired(String id){return peers.containsKey(id);}
 public FolderWatcher.Result watchResult(String id)throws Exception{Job j=jobs.get(id);if(j==null)throw new IOException("The automatic transfer was interrupted. Resume to retry.");return new FolderWatcher.Result(j.status,j.error);}
 public String sendWatchedFile(String id,File file,String watchId)throws Exception{
  if(watchId==null||!watchId.matches("[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}"))throw new IOException("Invalid watched-folder transfer.");
  return sendFiles(id,Collections.singletonList(file),watchId);
 }
 private String sendFiles(String id,List<File> files,String watchId)throws Exception{
  if(files.isEmpty()||files.size()>100)throw new IOException("Choose 1-100 files.");Job j=outgoing(id);j.watchId=watchId;j.sources=new ArrayList<>(files);
  senders.execute(()->{try{JSONArray list=new JSONArray();for(File f:files){if(j.cancelled)throw new IOException("Cancelled.");if(!f.isFile()||!f.getCanonicalPath().equals(f.getAbsolutePath())||f.length()>MAX_FILE)throw new IOException("Choose regular files up to 8 GiB.");long size=f.length(),modified=f.lastModified();MessageDigest sha=MessageDigest.getInstance("SHA-256");try(InputStream in=new FileInputStream(f)){byte[] b=new byte[65536];int n;long hashed=0;while((n=in.read(b))!=-1){if(j.cancelled)throw new IOException("Cancelled.");hashed+=n;if(hashed>size)throw new IOException("File size changed while hashing.");sha.update(b,0,n);}}if(f.length()!=size||f.lastModified()!=modified)throw new IOException("File changed while hashing.");list.put(new JSONObject().put("name",filename(f.getName())).put("size",size).put("sha256",hex(sha.digest())));validOffer(new JSONObject().put("files",list));j.total+=size;}JSONObject payload=new JSONObject().put("files",list);if(j.watchId!=null)payload.put("watchId",j.watchId);j.offer=validOffer(payload);runSend(j);}catch(Exception e){fail(j,e);}});return j.id;
 }
 public String sendText(String id,String text)throws Exception{JSONObject payload=validOffer(new JSONObject().put("files",new JSONArray()).put("text",text));Job j=outgoing(id);j.offer=payload;senders.execute(()->{try{runSend(j);}catch(Exception e){fail(j,e);}});return j.id;}
 private void runSend(Job j)throws Exception{
  if(server==null)throw new IOException("Enable transfers first.");
  JSONObject result=request(j.device,"/offers",j.offer,j,null,0);j.remoteId=result.getString("id");if(!j.remoteId.matches("[a-f0-9-]{36}"))throw new IOException("Invalid transfer response.");if(j.offer.has("watchId")&&result.optBoolean("complete")){j.bytes=j.total;j.status="complete";persist();return;}long until=System.currentTimeMillis()+300000;
  while(true){if(j.cancelled)throw new IOException("Cancelled.");if(System.currentTimeMillis()>until)throw new IOException("Receiver did not approve in time.");JSONObject r=request(j.device,"/offers/"+j.remoteId,null,j,null,0);String status=r.getString("status");if(status.equals("ready")||status.equals("complete"))break;if(!status.equals("waiting"))throw new IOException(r.optString("error","Receiver "+status));Thread.sleep(750);}
  j.status="transferring";persist();JSONArray list=j.offer.getJSONArray("files");for(int i=0;i<list.length();i++){JSONObject f=list.getJSONObject(i);request(j.device,"/offers/"+j.remoteId+"/files/"+i,null,j,j.sources.get(i),f.getLong("size"));j.acknowledged=i+1;}
  JSONObject end=request(j.device,"/offers/"+j.remoteId,null,j,null,0);if(!end.optString("status").equals("complete"))throw new IOException("Receiver did not confirm integrity.");j.status="complete";persist();
 }
 public String retry(String id)throws Exception{Job old=jobs.get(id);if(old==null||old.incoming||active(old)||old.device==null)throw new IOException("Choose the files again to retry this transfer.");if(old.offer!=null&&old.offer.has("text"))return sendText(old.fp,old.offer.getString("text"));if(old.acknowledged>=old.sources.size())throw new IOException("All uploads were acknowledged. Check receiver history first.");return sendFiles(old.fp,old.sources.subList(old.acknowledged,old.sources.size()));}
 private void fail(Job j,Exception e){if(!j.cancelled){j.status="error";j.error=message(e);}cleanup(j);try{persist();}catch(Exception ignored){notice="Could not save transfer history.";}}
 public void approve(String id,boolean yes)throws Exception{
  Job j=jobs.get(id);if(j==null||!j.incoming)throw new IOException("Unknown transfer.");synchronized(j){if(!j.status.equals("waiting")||j.busy)throw new IOException("Transfer is no longer waiting.");j.busy=true;}
  try{if(!yes){j.status="rejected";persist();return;}if(j.offer.getJSONArray("files").length()>0){if(store.destination()==null||store.destination().isEmpty())throw new IOException("Choose a receive folder first.");j.destination=store.destination();store.checkSpace(j.total);j.stage=store.temporary(j.id);if(!j.stage.mkdir())throw new IOException("Cannot create receive staging folder.");if(j.cancelled)throw new IOException("Cancelled.");j.status="ready";}else j.status="complete";j.expires=System.currentTimeMillis()+300000;persist();}finally{j.busy=false;if(j.cancelled)cleanup(j);}
 }
 public void cancel(String id)throws Exception{Job j=jobs.get(id);if(j==null||!active(j))return;j.status="cancelled";abort(j);if(!j.busy)cleanup(j);if(!j.incoming&&j.remoteId!=null)senders.execute(()->{try{request(j.device,"/offers/"+j.remoteId+"/cancel",new JSONObject(),null,null,0);}catch(Exception ignored){}});persist();}
 private void abort(Job j){j.cancelled=true;for(Socket s:j.sockets)try{s.close();}catch(Exception ignored){}}
 private void cleanup(Job j){if(j.stage==null)return;try{if(!j.stage.getCanonicalPath().equals(j.stage.getAbsolutePath()))return;for(int i=0;i<100;i++){File f=new File(j.stage,i+".part");if(f.isFile()&&f.getCanonicalPath().equals(f.getAbsolutePath()))f.delete();}if(j.stage.delete())j.stage=null;}catch(Exception ignored){}}
 private static void response(OutputStream out,JSONObject o,int code)throws Exception{byte[] b=o.toString().getBytes(StandardCharsets.UTF_8);String h="HTTP/1.1 "+code+" "+(code==200?"OK":"Error")+"\r\nContent-Type: application/json\r\nContent-Length: "+b.length+"\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n";out.write(h.getBytes(StandardCharsets.US_ASCII));out.write(b);out.flush();}
 private void serve(SSLSocket s){try{String ip=lan(s.getInetAddress().getHostAddress());long now=System.currentTimeMillis();long[] rate=rates.compute(ip,(k,r)->r==null||now-r[0]>60000?new long[]{now,1}:new long[]{r[0],r[1]+1});if(rates.size()>200)rates.clear();if(rate[1]>600)throw new IOException("Rate limit. Try later.");s.startHandshake();s.setSoTimeout(120000);HTTP h=headers(new BufferedInputStream(s.getInputStream()));String[] first=h.first.split(" ");if(first.length!=3||!first[1].startsWith("/v1/")||first[1].contains("?"))throw new IOException("Unknown endpoint.");String method=first[0],route=first[1].substring(3);JSONObject result;
   if(route.equals("/hello")&&method.equals("GET"))result=self();else{String remote=hash(s.getSession().getPeerCertificates()[0].getEncoded());result=route(remote,ip,method,route,h,s);}
   response(s.getOutputStream(),result,200);
  }catch(Exception e){try{response(s.getOutputStream(),new JSONObject().put("error",message(e)),400);}catch(Exception ignored){}}finally{connections.remove(s);try{s.close();}catch(Exception ignored){}}}
 private JSONObject route(String remote,String ip,String method,String route,HTTP h,Socket socket)throws Exception{
  if(route.equals("/pair/request")&&method.equals("POST")){if(pairs.size()>=8)throw new IOException("Too many pairing requests.");JSONObject input=readJSON(h),d=validDevice(input.getJSONObject("device"),ip);if(!remote.equals(d.getString("fingerprint")))throw new IOException("Client identity mismatch.");Pair p=new Pair();p.id=UUID.randomUUID().toString();p.nonce=input.getString("nonce");byte[] challenge=new byte[16];new SecureRandom().nextBytes(challenge);p.challenge=hex(challenge);p.code=pairCode(fingerprint,remote,p.nonce,p.challenge);p.device=d;p.expires=System.currentTimeMillis()+120000;pairs.put(p.id,p);return new JSONObject().put("id",p.id).put("challenge",p.challenge);}
  if(route.equals("/pair/finish")&&method.equals("POST")){Pair p=pairs.get(readJSON(h).getString("id"));if(p==null||p.outgoing||p.expires<System.currentTimeMillis()||!remote.equals(p.device.getString("fingerprint")))throw new IOException("Pairing expired or rejected.");if(!p.confirmed)return new JSONObject().put("accepted",false);if(peers.size()>=100&&!peers.containsKey(remote))throw new IOException("Trusted device limit reached.");peers.put(remote,p.device);persist();pairs.remove(p.id);return new JSONObject().put("accepted",true);}
  if(!peers.containsKey(remote))throw new IOException("Pair and confirm on both devices first.");
  if(route.equals("/offers")&&method.equals("POST")){JSONObject payload=validOffer(readJSON(h));Job j=new Job();j.id=UUID.randomUUID().toString();j.fp=remote;j.peer=peers.get(remote).getString("name");j.incoming=true;j.offer=payload;j.date=System.currentTimeMillis();j.expires=j.date+300000;JSONArray list=payload.getJSONArray("files");for(int i=0;i<list.length();i++)j.total+=list.getJSONObject(i).getLong("size");add(j);persist();return new JSONObject().put("id",j.id);}
  if(!route.matches("/offers/[a-f0-9-]{36}(/cancel|/files/[0-9]{1,3})?"))throw new IOException("Unknown endpoint.");String[] parts=route.split("/");Job j=jobs.get(parts[2]);if(j==null||!j.incoming||!remote.equals(j.fp))throw new IOException("Unknown transfer.");
  if(parts.length==3&&method.equals("GET"))return new JSONObject().put("status",j.status).put("error",j.error);
  if(parts.length==4&&parts[3].equals("cancel")&&method.equals("POST")){readJSON(h);cancel(j.id);return new JSONObject().put("cancelled",true);}
  if(parts.length==5&&parts[3].equals("files")&&method.equals("PUT")){upload(j,Integer.parseInt(parts[4]),h,socket);return new JSONObject().put("verified",true);}throw new IOException("Unknown endpoint.");
 }
 private void upload(Job j,int index,HTTP h,Socket socket)throws Exception{
  JSONObject f;synchronized(j){JSONArray list=j.offer.getJSONArray("files");if(j.busy||!j.status.equals("ready")||j.stage==null||index<0||index>=list.length()||j.received.contains(index))throw new IOException("Transfer not ready for this file.");f=list.getJSONObject(index);if(h.length!=f.getLong("size"))throw new IOException("File length differs from the approved offer.");j.busy=true;j.status="transferring";j.sockets.add(socket);}
  File temp=new File(j.stage,index+".part");try{if(!j.stage.getCanonicalPath().equals(j.stage.getAbsolutePath())||!temp.createNewFile())throw new IOException("Receive staging conflict.");MessageDigest hash=MessageDigest.getInstance("SHA-256");long read=0;try(FileOutputStream out=new FileOutputStream(temp)){byte[] b=new byte[65536];while(read<h.length){if(j.cancelled)throw new IOException("Cancelled.");int n=h.input.read(b,0,(int)Math.min(b.length,h.length-read));if(n<0)throw new EOFException("Transfer interrupted.");read+=n;j.bytes+=n;j.expires=System.currentTimeMillis()+300000;hash.update(b,0,n);out.write(b,0,n);}if(!hex(hash.digest()).equals(f.getString("sha256")))throw new IOException("SHA-256 integrity check failed. No file was saved.");out.getFD().sync();}
   if(j.cancelled)throw new IOException("Cancelled.");String saved=store.save(temp,f.getString("name"),f.getString("sha256"),f.getLong("size"),j.destination,()->j.cancelled);j.saved.add(saved);j.received.add(index);temp.delete();j.status=j.cancelled?"cancelled":j.received.size()==j.offer.getJSONArray("files").length()?"complete":"ready";if(j.status.equals("complete")||j.cancelled)cleanup(j);persist();
  }catch(Exception e){fail(j,e);throw e;}finally{j.busy=false;j.sockets.remove(socket);if(j.cancelled)cleanup(j);}
 }
 @Override public void close(){pairs.clear();SSLServerSocket s=server;server=null;if(s!=null)try{s.close();}catch(Exception ignored){}MulticastSocket m=udp;udp=null;if(m!=null)m.close();timer.shutdownNow();for(Job j:history)if(active(j)){j.status="cancelled";abort(j);if(!j.busy)cleanup(j);}for(Socket c:connections)try{c.close();}catch(Exception ignored){}workers.shutdownNow();senders.shutdownNow();try{persist();}catch(Exception ignored){}notice="Transfers are off.";}
}

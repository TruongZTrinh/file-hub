package com.personal.filehub;

import java.io.*;
import java.util.*;
import java.util.function.BooleanSupplier;
import org.json.*;

/** Single-worker coordinator. Only requestPause() and state() are called from other threads. */
public final class FolderWatcher {
 public static final int MAX_ENTRIES=10000;
 public static final long STABLE_MS=5000;
 public interface Journal {String read() throws Exception; void write(String json) throws Exception;}
 public static final class SourceChangedException extends IOException {public SourceChangedException(){super("Waiting for the file to finish saving.");}}
 public interface Source {
  List<Entry> list(String scope) throws Exception;
  Snapshot snapshot(String scope,Entry entry,String transferId,BooleanSupplier cancelled) throws Exception;
  void discard(File file) throws Exception;
 }
 public interface Transport {
  boolean paired(String peer) throws Exception;
  String send(String peer,File file,String transferId) throws Exception;
  Result result(String job) throws Exception;
  void cancel(String job) throws Exception;
 }
 public static final class Entry {
  public final String id,name; public final long size,modified;
  public Entry(String id,String name,long size,long modified){this.id=id;this.name=name;this.size=size;this.modified=modified;}
  public String signature(){return name+"\n"+size+"\n"+modified;}
 }
 public static final class Snapshot {
  public final File file; public final String sha256;
  public Snapshot(File file,String sha256){this.file=file;this.sha256=sha256;}
 }
 public static final class Result {
  public final String status,error;
  public Result(String status,String error){this.status=status;this.error=error;}
 }
 private static final class Observation {String signature;long since;Observation(String s,long t){signature=s;since=t;}}
 private final Journal journal;private final Source source;private final Transport transport;
 private final Map<String,Observation> observations=new HashMap<>();
 private JSONObject records=new JSONObject();
 private String scope="",label="",peer="",job="",activeId="",problem="";
 private File staged;
 private boolean enabled;
 private long retryAt;private int failures;
 private volatile boolean pauseRequested;
 private volatile String view="{\"configured\":false,\"enabled\":false,\"sent\":0,\"pending\":0,\"error\":\"\",\"status\":\"Choose a source folder and a paired PC.\"}";

 public FolderWatcher(Journal journal,Source source,Transport transport){this.journal=journal;this.source=source;this.transport=transport;}
 public void restore() throws Exception {
  String saved=journal.read();
  if(saved==null||saved.isEmpty()){publish("Choose a source folder and a paired PC.");return;}
  if(saved.length()>16*1024*1024)throw new IOException("Automatic send history is too large.");
  JSONObject data=new JSONObject(saved);
  if(data.getInt("version")!=1)throw new IOException("Unsupported automatic send history. Existing history was preserved.");
  scope=data.getString("scope");label=data.getString("label");peer=data.getString("peer");records=data.getJSONObject("records");
  if(records.length()>MAX_ENTRIES||!peer.matches("[a-f0-9]{64}"))throw new IOException("Invalid automatic send history. Existing history was preserved.");
  for(Iterator<String> keys=records.keys();keys.hasNext();){JSONObject record=records.getJSONObject(keys.next());String state=record.getString("state");if(!Arrays.asList("ignored","sent","pending").contains(state))throw new IOException("Invalid automatic send history.");if(state.equals("pending")&&!record.getString("watchId").matches("[a-f0-9-]{36}"))throw new IOException("Invalid pending transfer.");}
  enabled=data.getBoolean("enabled");problem=data.optString("error","");pauseRequested=false;
  publish(enabled?"Watching for new files.":"Automatic sending is paused.");
 }
 public JSONObject state() throws Exception {return new JSONObject(view);}
 public void requestPause(){pauseRequested=true;}
 public void start(String nextScope,String nextLabel,String nextPeer) throws Exception {
  if(!nextPeer.matches("[a-f0-9]{64}")||!transport.paired(nextPeer))throw new IOException("Pair with the receiving PC first.");
  if(!job.isEmpty())throw new IOException("Pause the current transfer before changing the watched folder.");
  if(nextScope.equals(scope)&&nextPeer.equals(peer)){resume();return;}
  List<Entry> existing=source.list(nextScope);validate(existing);
  JSONObject baseline=new JSONObject();for(Entry entry:existing)baseline.put(entry.id,new JSONObject().put("signature",entry.signature()).put("state","ignored"));
  // Commit the new baseline before enabling the watcher. Never send the folder's existing contents implicitly.
  String saved=new JSONObject().put("version",1).put("scope",nextScope).put("label",nextLabel).put("peer",nextPeer).put("enabled",true).put("records",baseline).put("error","").toString();
  writeJournal(saved);scope=nextScope;label=nextLabel;peer=nextPeer;records=baseline;enabled=true;pauseRequested=false;problem="";retryAt=0;failures=0;observations.clear();publish("Watching for new files. Existing files were left out.");
 }
 public void resume() throws Exception {
  if(scope.isEmpty())throw new IOException("Choose a source folder and a paired PC first.");
  if(!transport.paired(peer))throw new IOException("Pair with the receiving PC again, then choose it in settings.");
  source.list(scope);enabled=true;pauseRequested=false;problem="";retryAt=0;failures=0;
  try{save();}catch(Exception e){enabled=false;throw e;}publish("Watching for new files.");
 }
 public void pause() throws Exception {
  if(scope.isEmpty())return;
  pauseRequested=true;enabled=false;if(!job.isEmpty())transport.cancel(job);
  problem="";try{save();clearStaged();job="";activeId="";}finally{publish("Automatic sending is paused. Originals stay on your phone.");}
 }
 public void retryNow() throws Exception {if(!enabled)resume();else{problem="";retryAt=0;failures=0;publish("Checking for new files.");}}
 public void close() throws Exception {pauseRequested=true;if(!job.isEmpty())transport.cancel(job);clearStaged();job="";publish("Transfers are off. Enable transfers to resume watching.");}
 public void tick(long now) {
  if(!enabled||pauseRequested)return;
  try {
   if(!transport.paired(peer))throw new IOException("The receiving PC is no longer paired. Pair again and choose it in settings.");
   if(!job.isEmpty()) {
    Result result=transport.result(job);
    if(Arrays.asList("waiting","ready","transferring").contains(result.status)){publish("Sending "+records.getJSONObject(activeId).optString("name","a new file")+".");return;}
    if(result.status.equals("complete")){
     records.getJSONObject(activeId).put("state","sent");problem="";save();clearStaged();job="";activeId="";failures=0;retryAt=0;
    }else{
     String reason=result.error==null||result.error.isEmpty()?"The receiving PC declined or cancelled the transfer.":result.error;
     save();clearStaged();job="";activeId="";
     if(result.status.equals("cancelled")||result.status.equals("rejected"))throw new IOException(reason+" Resume automatic sending when ready.");
     retryOrPause(reason,now);return;
    }
   }
   if(now<retryAt){publish("Waiting for the PC. Retrying automatically.");return;}
   List<Entry> entries=source.list(scope);validate(entries);
   Set<String> present=new HashSet<>();for(Entry entry:entries)present.add(entry.id);observations.keySet().retainAll(present);
   boolean removed=false;for(Iterator<String> keys=records.keys();keys.hasNext();){String id=keys.next();JSONObject record=records.getJSONObject(id);if(record.getString("state").equals("pending")&&!present.contains(id)){record.put("state","ignored");removed=true;}}if(removed)save();
   for(Entry entry:entries){
    JSONObject known=records.optJSONObject(entry.id);
    if(known!=null&&entry.signature().equals(known.getString("signature"))&&!known.getString("state").equals("pending"))continue;
    Observation observed=observations.get(entry.id);
    if(observed==null||!observed.signature.equals(entry.signature())){observations.put(entry.id,new Observation(entry.signature(),now));continue;}
    if(now-observed.since<STABLE_MS)continue;
    if(known==null||!entry.signature().equals(known.getString("signature"))){
     if(known==null&&records.length()>=MAX_ENTRIES)throw new IOException("The watched folder reached its 10,000-file history limit. Choose another source folder.");
     known=new JSONObject().put("signature",entry.signature()).put("name",entry.name).put("state","pending").put("watchId",UUID.randomUUID().toString());records.put(entry.id,known);save();
    }
    activeId=entry.id;publish("Preparing "+entry.name+".");
    Snapshot copy;
    try{copy=source.snapshot(scope,entry,known.getString("watchId"),()->pauseRequested||Thread.currentThread().isInterrupted());}
    catch(SourceChangedException changed){observations.remove(entry.id);activeId="";publish("Waiting for the file to finish saving.");return;}
    staged=copy.file;
    if(pauseRequested){clearStaged();return;}
    if(!copy.sha256.matches("[a-f0-9]{64}"))throw new IOException("Cannot verify the source snapshot.");
    if(known.has("sha256")&&!known.getString("sha256").equals(copy.sha256))throw new IOException("A queued file changed without updated metadata. Pause and select another source folder to review it.");
    known.put("sha256",copy.sha256);save();
    if(pauseRequested){clearStaged();return;}
    try{job=transport.send(peer,copy.file,known.getString("watchId"));problem="";publish("Sending "+entry.name+".");}
    catch(Exception e){clearStaged();activeId="";retryOrPause(message(e),now);}
    return;
   }
   publish("Watching for new files.");
  }catch(Exception e){if(pauseRequested)return;enabled=false;problem=message(e);try{if(!job.isEmpty())transport.cancel(job);save();clearStaged();job="";activeId="";}catch(Exception ignored){}publish("Automatic sending needs attention.");}
 }
 private void retryOrPause(String reason,long now)throws Exception{
  problem=reason;
  if(reason.toLowerCase(Locale.ROOT).matches(".*(timed out|timeout|refused|unreachable|connection|connect to|socket|reset|at most five|not visible).*")){
   retryAt=now+Math.min(300000,15000L*(1L<<Math.min(5,failures++)));save();publish("Waiting for the PC. Retrying automatically.");
  }else{enabled=false;save();publish("Automatic sending needs attention.");}
 }
 private static String message(Exception e){return e.getMessage()==null?"Automatic sending failed. Check the source folder and receiving PC.":e.getMessage();}
 private void validate(List<Entry> entries)throws Exception{
  if(entries.size()>MAX_ENTRIES)throw new IOException("Choose a source folder with at most 10,000 files.");Set<String> ids=new HashSet<>();
  for(Entry entry:entries){TransferEngine.filename(entry.name);if(entry.id==null||entry.id.length()>4096||!ids.add(entry.id)||entry.size<0||entry.size>TransferEngine.MAX_FILE||entry.modified<0)throw new IOException("The source folder has unsupported file metadata or a file above 8 GiB.");}
 }
 private void writeJournal(String json)throws Exception{if(json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>16*1024*1024)throw new IOException("Automatic send history is too large. Choose a smaller source folder.");journal.write(json);}
 private void save()throws Exception{writeJournal(new JSONObject().put("version",1).put("scope",scope).put("label",label).put("peer",peer).put("enabled",enabled).put("records",records).put("error",problem).toString());}
 private void clearStaged()throws Exception{if(staged!=null){source.discard(staged);staged=null;}}
 private void publish(String status){try{int sent=0,pending=0;for(Iterator<String> keys=records.keys();keys.hasNext();){String state=records.getJSONObject(keys.next()).getString("state");if(state.equals("sent"))sent++;if(state.equals("pending"))pending++;}view=new JSONObject().put("configured",!scope.isEmpty()).put("scope",scope).put("label",label).put("peer",peer).put("enabled",enabled&&!pauseRequested).put("sent",sent).put("pending",pending).put("error",problem).put("status",status).toString();}catch(Exception ignored){}}
}

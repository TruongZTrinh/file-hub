import com.personal.filehub.*;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.function.BooleanSupplier;
import org.json.*;

/** Synthetic actual-files test of the same coordinator used by the Android service. */
public final class WatcherHarness {
 static int checks;
 static void check(boolean value,String message){checks++;if(!value)throw new AssertionError(message);}
 static final class MemoryJournal implements FolderWatcher.Journal {
  String value;boolean fail;Runnable onSnapshotCommit;
  public String read(){return value;}
  public void write(String json)throws Exception{if(fail)throw new IOException("Disk full");value=json;if(onSnapshotCommit!=null&&json.contains("\"sha256\"")){Runnable callback=onSnapshotCommit;onSnapshotCommit=null;callback.run();}}
 }
 static final class Source implements FolderWatcher.Source {
  final File source,staging;boolean denied,changing;Runnable duringCopy;
  Source(File root)throws Exception{source=new File(root,"source");staging=new File(root,"staging");source.mkdirs();staging.mkdirs();}
  public List<FolderWatcher.Entry> list(String scope)throws Exception{
   if(denied)throw new IOException("Source folder access expired. Choose it again.");List<FolderWatcher.Entry> entries=new ArrayList<>();File[] files=source.listFiles();if(files!=null){Arrays.sort(files,Comparator.comparing(File::getName));for(File f:files)if(f.isFile())entries.add(new FolderWatcher.Entry(f.getName(),f.getName(),f.length(),f.lastModified()));}return entries;
  }
  public FolderWatcher.Snapshot snapshot(String scope,FolderWatcher.Entry entry,String id,BooleanSupplier cancelled)throws Exception{
   if(changing){changing=false;throw new FolderWatcher.SourceChangedException();}
   File directory=new File(staging,UUID.randomUUID().toString());directory.mkdir();File file=new File(directory,entry.name);Files.copy(new File(source,entry.id).toPath(),file.toPath());
   if(duringCopy!=null){duringCopy.run();duringCopy=null;}
   return new FolderWatcher.Snapshot(file,TransferEngine.hash(Files.readAllBytes(file.toPath())));
  }
  public void discard(File file)throws Exception{Files.deleteIfExists(file.toPath());Files.deleteIfExists(file.getParentFile().toPath());}
  void add(String name,String text)throws Exception{Files.writeString(new File(source,name).toPath(),text);}
 }
 static final class Transport implements FolderWatcher.Transport {
  boolean paired=true,offline;int sends;String lastId;final Map<String,FolderWatcher.Result> jobs=new HashMap<>();
  public boolean paired(String peer){return paired;}
  public String send(String peer,File file,String id)throws Exception{if(offline)throw new IOException("Connection timed out.");lastId=id;String job="job-"+(++sends);jobs.put(job,new FolderWatcher.Result("waiting",""));return job;}
  public FolderWatcher.Result result(String job){return jobs.get(job);}
  public void cancel(String job){jobs.put(job,new FolderWatcher.Result("cancelled","Cancelled"));}
  void finish(String status,String message){jobs.put("job-"+sends,new FolderWatcher.Result(status,message));}
 }
 public static void main(String[] args)throws Exception{
  File root=new File(args[0]).getCanonicalFile();String permitted=new File(".test-tmp").getCanonicalPath()+File.separator;if(!root.getPath().startsWith(permitted))throw new IOException("Synthetic workspace directory required.");root.mkdirs();
  String peer=String.join("",Collections.nCopies(64,"a"));MemoryJournal journal=new MemoryJournal();Source source=new Source(root);Transport transport=new Transport();FolderWatcher watcher=new FolderWatcher(journal,source,transport);
  source.add("existing.png","original");watcher.start("authorized-local-tree","Screenshots",peer);watcher.tick(0);watcher.tick(10000);check(transport.sends==0,"Existing files must not be sent");
  source.add("new.png","new screenshot");watcher.tick(10001);watcher.tick(14000);check(transport.sends==0,"Wait for stable metadata");watcher.tick(15001);check(transport.sends==1,"Stable new file is sent automatically");check(watcher.state().getInt("pending")==1,"Delivery stays pending before acknowledgement");
  String firstId=transport.lastId;transport.finish("complete","");watcher.tick(16000);check(watcher.state().getInt("sent")==1,"Verified completion recorded");check(source.staging.list().length==0,"Private snapshot cleaned after delivery");check(Files.readString(new File(source.source,"new.png").toPath()).equals("new screenshot"),"Original retained");
  FolderWatcher restarted=new FolderWatcher(journal,source,transport);restarted.restore();restarted.tick(20000);restarted.tick(26000);check(transport.sends==1,"Restart does not resend delivered files");
  source.add("growing.png","one");restarted.tick(30000);source.add("growing.png","two longer");restarted.tick(35000);restarted.tick(39000);check(transport.sends==1,"Changed size resets stability window");restarted.tick(40000);check(transport.sends==2,"Finished file sends after settling");transport.finish("error","Connection timed out.");restarted.tick(41000);check(restarted.state().getBoolean("enabled"),"Network failure stays queued");String retryId=transport.lastId;restarted.tick(42000);check(transport.sends==2,"Network failures back off");
  FolderWatcher recovering=new FolderWatcher(journal,source,transport);recovering.restore();recovering.tick(50000);recovering.tick(55000);check(transport.sends==3&&retryId.equals(transport.lastId),"Retry after process restart preserves delivery identity");check(!firstId.equals(retryId),"Different files have independent delivery identities");
  transport.finish("error","A file with this name already exists. Choose another destination.");recovering.tick(56000);check(!recovering.state().getBoolean("enabled"),"Filename conflict pauses automatic sending");check(!recovering.state().getString("error").isEmpty(),"Conflict remains actionable");check(new File(source.source,"growing.png").exists(),"Conflict never removes source");
  recovering.resume();recovering.tick(60000);check(transport.sends==4,"Explicit resume retries pending file");transport.finish("cancelled","Cancelled by receiver");recovering.tick(61000);check(!recovering.state().getBoolean("enabled"),"Cancellation is respected without automatic resend");
  recovering.resume();source.duringCopy=recovering::requestPause;recovering.tick(62000);int before=transport.sends;recovering.pause();check(transport.sends==before,"Pause during snapshot prevents another send");check(source.staging.list().length==0,"Cancelled snapshot cleaned");
  recovering.resume();source.denied=true;recovering.tick(70000);check(!recovering.state().getBoolean("enabled")&&recovering.state().getString("error").contains("access expired"),"Revoked access pauses with recovery guidance");source.denied=false;
  MemoryJournal broken=new MemoryJournal();broken.value="not JSON";try{new FolderWatcher(broken,source,transport).restore();throw new AssertionError("Corrupt ledger accepted");}catch(JSONException expected){checks++;}
  MemoryJournal full=new MemoryJournal();full.fail=true;FolderWatcher blocked=new FolderWatcher(full,source,transport);try{blocked.start("different-tree","Folder",peer);throw new AssertionError("Failed baseline commit accepted");}catch(IOException expected){checks++;}check(!blocked.state().getBoolean("enabled"),"Failed baseline write never enables sending");
  MemoryJournal changingJournal=new MemoryJournal();Source changingSource=new Source(new File(root,"changing"));Transport changingTransport=new Transport();FolderWatcher settling=new FolderWatcher(changingJournal,changingSource,changingTransport);settling.start("tree","Folder",peer);changingSource.add("saving.png","data");settling.tick(0);changingSource.changing=true;settling.tick(5000);check(changingTransport.sends==0&&settling.state().getBoolean("enabled"),"Snapshot races wait rather than sending partial data");settling.tick(6000);settling.tick(11000);check(changingTransport.sends==1,"Changed source can settle and recover");
  changingTransport.finish("complete","");settling.tick(12000);changingSource.add("left-folder.png","new file");settling.tick(13000);changingTransport.offline=true;settling.tick(18000);check(settling.state().getInt("pending")==1,"Offline file remains queued");Files.delete(new File(changingSource.source,"left-folder.png").toPath());settling.tick(34000);check(settling.state().getInt("pending")==0,"Files removed by another app do not remain as ghost queue entries");
  MemoryJournal lateJournal=new MemoryJournal();Source lateSource=new Source(new File(root,"late-pause"));Transport lateTransport=new Transport();FolderWatcher late=new FolderWatcher(lateJournal,lateSource,lateTransport);late.start("tree","Folder",peer);lateSource.add("new.png","data");late.tick(0);lateJournal.onSnapshotCommit=late::requestPause;late.tick(5000);check(lateTransport.sends==0,"Pause during journal commit prevents a late network send");late.pause();check(lateSource.staging.list().length==0,"Late-cancelled private snapshot cleaned");check(new File(lateSource.source,"new.png").exists(),"Late pause preserves the original");
  System.out.println(new JSONObject().put("checks",checks).put("baselineSkipped",true).put("stableFilesOnly",true).put("durableRetryIdentity",true).put("pauseAndCancellation",true).put("revokedPermission",true).put("sourcePreserved",true).put("conflictPaused",true).put("corruptLedgerPreserved",true).put("snapshotRaceRecovery",true).put("pauseDuringCommit",true).put("removedSourceQueueRecovery",true));
 }
}

package com.personal.filehub;

import android.content.Context;
import android.util.AtomicFile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Owns one read-only folder watcher for the lifetime of the visible transfer service. */
final class AutoSendManager implements Closeable {
 interface Completion {void done(Exception error);}
 private interface Action {void run() throws Exception;}
 private final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor();
 private final FolderWatcher watcher;
 private volatile String commandError="";
 private volatile boolean unavailable,closed;
 AutoSendManager(Context context,TransferEngine engine)throws Exception {
  AtomicFile journal=new AtomicFile(new File(context.getFilesDir(),"watch-folder-v1.json"));
  FolderWatcher.Journal store=new FolderWatcher.Journal(){
   public String read()throws Exception{if(!journal.getBaseFile().exists())return null;if(journal.getBaseFile().length()>16L*1024*1024)throw new IOException("Automatic send history is too large.");return new String(journal.readFully(),StandardCharsets.UTF_8);}
   public void write(String json)throws Exception{FileOutputStream out=null;try{out=journal.startWrite();out.write(json.getBytes(StandardCharsets.UTF_8));journal.finishWrite(out);}catch(Exception e){if(out!=null)journal.failWrite(out);throw e;}}
  };
  FolderWatcher.Transport transport=new FolderWatcher.Transport(){
   public boolean paired(String peer){return engine.isPaired(peer);}
   public String send(String peer,File file,String id)throws Exception{return engine.sendWatchedFile(peer,file,id);}
   public FolderWatcher.Result result(String job)throws Exception{return engine.watchResult(job);}
   public void cancel(String job)throws Exception{engine.cancel(job);}
  };
  watcher=new FolderWatcher(store,new AndroidWatchSource(context),transport);
  worker.execute(()->{try{watcher.restore();}catch(Exception e){unavailable=true;commandError="Cannot read automatic send history. Existing files and history were preserved. Check phone storage before trying again.";}});
  worker.scheduleWithFixedDelay(()->{if(!closed&&!unavailable)watcher.tick(System.currentTimeMillis());},1,5,TimeUnit.SECONDS);
 }
 JSONObject state()throws Exception{JSONObject state=watcher.state();if(!commandError.isEmpty())state.put("error",commandError);return state;}
 private void submit(Action action,Completion completion){
  if(closed){completion.done(new IOException("Enable transfers to use automatic sending."));return;}
  try{worker.execute(()->{Exception failure=null;try{if(unavailable)throw new IOException(commandError);commandError="";action.run();}catch(Exception e){failure=e;commandError=e.getMessage()==null?"Automatic sending failed. Check the source folder and receiving PC.":e.getMessage();}completion.done(failure);});}
  catch(RejectedExecutionException e){completion.done(new IOException("Enable transfers to use automatic sending."));}
 }
 void start(String scope,String label,String peer,Completion completion){submit(()->watcher.start(scope,label,peer),completion);}
 void pause(Completion completion){watcher.requestPause();submit(watcher::pause,completion);}
 void resume(Completion completion){submit(watcher::resume,completion);}
 void retry(Completion completion){submit(watcher::retryNow,completion);}
 public synchronized void close(){if(closed)return;closed=true;watcher.requestPause();worker.execute(()->{try{watcher.close();}catch(Exception ignored){}});worker.shutdown();}
}

package com.personal.filehub;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.AtomicFile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.function.BooleanSupplier;
final class AndroidStore implements TransferEngine.Store {
 private final Context context;
 private final AtomicFile state;
 AndroidStore(Context context){this.context=context.getApplicationContext();this.state=new AtomicFile(new File(context.getFilesDir(),"transfers-v1.json"));}
 public String read()throws Exception{if(!state.getBaseFile().exists())return null;if(state.getBaseFile().length()>16*1024*1024)throw new IOException("Transfer history is too large.");return new String(state.readFully(),StandardCharsets.UTF_8);}
 public void write(String text)throws Exception{FileOutputStream out=null;try{out=state.startWrite();out.write(text.getBytes(StandardCharsets.UTF_8));state.finishWrite(out);}catch(Exception e){if(out!=null)state.failWrite(out);throw e;}}
 public File temporary(String id)throws Exception{if(!id.matches("[a-f0-9-]{36}"))throw new IOException("Invalid staging identifier.");File base=new File(context.getCacheDir().getCanonicalFile(),"incoming-v1");if(!base.isDirectory()&&!base.mkdirs())throw new IOException("Cannot create private receive cache.");File f=new File(base,id);if(!f.getCanonicalPath().equals(f.getAbsolutePath()))throw new IOException("Invalid staging folder.");return f;}
 public String destination(){return context.getSharedPreferences("transfer-settings-v1",0).getString("receiveTree","");}
 public void checkSpace(long size)throws Exception{if(context.getCacheDir().getUsableSpace()<size+16L*1024*1024)throw new IOException("Not enough device space to verify this transfer.");}
 static void setDestination(Context context,Uri uri,int flags)throws Exception{
  if(uri==null||!"content".equals(uri.getScheme())||!DocumentsContract.isTreeUri(uri))throw new IOException("Choose a receive folder using the system picker.");
  int grant=flags&(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);if(grant!=(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION))throw new IOException("Folder needs read and write access.");
  context.getContentResolver().takePersistableUriPermission(uri,grant);context.getSharedPreferences("transfer-settings-v1",0).edit().putString("receiveTree",uri.toString()).apply();
 }
 private void permission(Uri tree)throws Exception{if(!DocumentsContract.isTreeUri(tree)||!"content".equals(tree.getScheme()))throw new IOException("Invalid receive folder.");for(UriPermission p:context.getContentResolver().getPersistedUriPermissions())if(p.getUri().equals(tree)&&p.isReadPermission()&&p.isWritePermission())return;throw new IOException("Folder access expired. Choose a receive folder again.");}
 public String save(File verified,String name,String sha,long size,String destination,BooleanSupplier cancelled)throws Exception{
  TransferEngine.filename(name);Uri tree=Uri.parse(destination);permission(tree);ContentResolver cr=context.getContentResolver();String id=DocumentsContract.getTreeDocumentId(tree);Uri parent=DocumentsContract.buildDocumentUriUsingTree(tree,id);Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,id);
  try(Cursor c=cr.query(children,new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){if(c==null)throw new IOException("Cannot inspect receive folder.");int count=0;while(c.moveToNext()){if(++count>50000)throw new IOException("Receive folder is too large. Choose an empty folder.");if(name.equalsIgnoreCase(c.getString(0)))throw new IOException("A file with this name already exists. Choose another folder or rename before retrying.");}}
  if(cancelled.getAsBoolean())throw new IOException("Cancelled.");String ext=name.contains(".")?name.substring(name.lastIndexOf(".")+1).toLowerCase(Locale.ROOT):"";String mime=android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);Uri created=DocumentsContract.createDocument(cr,parent,mime==null?"application/octet-stream":mime,name);if(created==null)throw new IOException("Cannot create destination file.");boolean complete=false;
  try{
   try(Cursor c=cr.query(created,new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){if(c==null||!c.moveToFirst()||!name.equals(c.getString(0)))throw new IOException("Destination filename changed. Existing files were preserved.");}
   try(InputStream in=new FileInputStream(verified);OutputStream out=cr.openOutputStream(created,"w")){if(out==null)throw new IOException("Cannot write destination.");byte[] buffer=new byte[65536];int n;while((n=in.read(buffer))!=-1){if(cancelled.getAsBoolean())throw new IOException("Cancelled.");out.write(buffer,0,n);}out.flush();}
   // Providers may buffer or truncate writes. Verify the saved document before acknowledging completion.
   MessageDigest digest=MessageDigest.getInstance("SHA-256");long read=0;try(InputStream in=cr.openInputStream(created)){if(in==null)throw new IOException("Cannot verify destination.");byte[] b=new byte[65536];int n;while((n=in.read(b))!=-1){if(cancelled.getAsBoolean())throw new IOException("Cancelled.");read+=n;if(read>size)throw new IOException("Saved file size differs.");digest.update(b,0,n);}}
   StringBuilder actual=new StringBuilder();for(byte b:digest.digest())actual.append(String.format(Locale.ROOT,"%02x",b&255));if(read!=size||!sha.equals(actual.toString()))throw new IOException("Saved document failed SHA-256 verification.");if(cancelled.getAsBoolean())throw new IOException("Cancelled.");complete=true;return created.toString();
  }finally{if(!complete){boolean removed=false;try{removed=DocumentsContract.deleteDocument(cr,created);}catch(Exception ignored){}if(!removed)throw new IOException("Transfer failed. A partial new document may remain in the receive folder. Existing files were preserved.");}}
 }
}

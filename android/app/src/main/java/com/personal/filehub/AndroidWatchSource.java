package com.personal.filehub;

import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import java.io.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.function.BooleanSupplier;

/** Read-only access to one explicitly granted local folder; never deletes or modifies its documents. */
final class AndroidWatchSource implements FolderWatcher.Source {
 private final Context context;
 private final File cache;
 private static final String[] COLUMNS={DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_SIZE,DocumentsContract.Document.COLUMN_LAST_MODIFIED,DocumentsContract.Document.COLUMN_MIME_TYPE};
 AndroidWatchSource(Context context)throws Exception{this.context=context.getApplicationContext();cache=new File(context.getCacheDir().getCanonicalFile(),"watch-outgoing-v1");}
 static String grant(Context context,Uri tree,int flags)throws Exception{
  if(tree==null||!DocumentsContract.isTreeUri(tree)||!"com.android.externalstorage.documents".equals(tree.getAuthority()))throw new IOException("Choose a local source folder in internal storage or on an SD card.");
  if((flags&Intent.FLAG_GRANT_READ_URI_PERMISSION)==0)throw new IOException("Allow read access to the source folder.");
  context.getContentResolver().takePersistableUriPermission(tree,Intent.FLAG_GRANT_READ_URI_PERMISSION);
  return tree.toString();
 }
 static String label(Context context,String scope)throws Exception{
  Uri tree=Uri.parse(scope);String id=DocumentsContract.getTreeDocumentId(tree);
  try(Cursor c=context.getContentResolver().query(DocumentsContract.buildDocumentUriUsingTree(tree,id),new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){
   if(c==null||!c.moveToFirst())throw new IOException("Cannot read the selected source folder.");
   String path=id.startsWith("primary:")?"Internal storage / "+id.substring(8):c.getString(0);return path;
  }
 }
 private Uri permission(String scope)throws Exception{
  Uri tree=Uri.parse(scope);if(!"content".equals(tree.getScheme())||!DocumentsContract.isTreeUri(tree)||!"com.android.externalstorage.documents".equals(tree.getAuthority()))throw new IOException("Choose a local source folder again.");
  for(UriPermission grant:context.getContentResolver().getPersistedUriPermissions())if(grant.getUri().equals(tree)&&grant.isReadPermission())return tree;
  throw new IOException("Source folder access expired. Choose the source folder again.");
 }
 private static void child(Uri tree,String id)throws Exception{
  String root=DocumentsContract.getTreeDocumentId(tree);String prefix=root.endsWith(":")?root:root+"/";
  if(!id.startsWith(prefix)||id.length()<=prefix.length()||id.substring(prefix.length()).contains("/"))throw new IOException("A document is outside the selected source folder.");
 }
 private FolderWatcher.Entry entry(Uri tree,Cursor cursor)throws Exception{
  String id=cursor.getString(0),name=cursor.getString(1);child(tree,id);
  if(cursor.isNull(2)||cursor.isNull(3))throw new IOException("The source provider does not report file sizes and changes. Choose a local folder.");
  return new FolderWatcher.Entry(id,name,cursor.getLong(2),cursor.getLong(3));
 }
 public List<FolderWatcher.Entry> list(String scope)throws Exception{
  Uri tree=permission(scope);String root=DocumentsContract.getTreeDocumentId(tree);
  List<FolderWatcher.Entry> entries=new ArrayList<>();
  try(Cursor c=context.getContentResolver().query(DocumentsContract.buildChildDocumentsUriUsingTree(tree,root),COLUMNS,null,null,null)){
   if(c==null)throw new IOException("Cannot scan the source folder. Choose it again.");int count=0;
   while(c.moveToNext()){
    if(++count>FolderWatcher.MAX_ENTRIES)throw new IOException("Choose a source folder with at most 10,000 entries.");
    if(DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(4)))continue;
    String name=c.getString(1);if(name==null||name.startsWith(".")||name.toLowerCase(Locale.ROOT).matches(".*\\.(tmp|part|partial|crdownload)$"))continue;
    entries.add(entry(tree,c));
   }
  }
  return entries;
 }
 private FolderWatcher.Entry current(Uri tree,String id)throws Exception{
  child(tree,id);try(Cursor c=context.getContentResolver().query(DocumentsContract.buildDocumentUriUsingTree(tree,id),COLUMNS,null,null,null)){
   if(c==null||!c.moveToFirst())throw new FolderWatcher.SourceChangedException();return entry(tree,c);
  }
 }
 public FolderWatcher.Snapshot snapshot(String scope,FolderWatcher.Entry expected,String transferId,BooleanSupplier cancelled)throws Exception{
  Uri tree=permission(scope);TransferEngine.filename(expected.name);
  if(!current(tree,expected.id).signature().equals(expected.signature()))throw new FolderWatcher.SourceChangedException();
  if(context.getCacheDir().getUsableSpace()<expected.size+16L*1024*1024)throw new IOException("Not enough phone space to prepare a watched file. Free space and resume.");
  if(!cache.exists()&&!cache.mkdir())throw new IOException("Cannot create automatic send cache.");
  if(!cache.getCanonicalPath().equals(cache.getAbsolutePath()))throw new IOException("Automatic send cache changed.");
  File directory=new File(cache,UUID.randomUUID().toString());if(!directory.mkdir())throw new IOException("Cannot create a source snapshot.");
  File file=new File(directory,expected.name);boolean complete=false;
  try {
   MessageDigest digest=MessageDigest.getInstance("SHA-256");long size=0;
   try(InputStream in=context.getContentResolver().openInputStream(DocumentsContract.buildDocumentUriUsingTree(tree,expected.id));FileOutputStream out=new FileOutputStream(file)){
    if(in==null)throw new IOException("Cannot open the watched file.");byte[] buffer=new byte[65536];int read;
    while((read=in.read(buffer))!=-1){if(cancelled.getAsBoolean())throw new IOException("Automatic sending paused.");size+=read;if(size>expected.size)throw new FolderWatcher.SourceChangedException();out.write(buffer,0,read);digest.update(buffer,0,read);}out.getFD().sync();
   }
   permission(scope);
   if(size!=expected.size||!current(tree,expected.id).signature().equals(expected.signature()))throw new FolderWatcher.SourceChangedException();
   if(cancelled.getAsBoolean())throw new IOException("Automatic sending paused.");
   StringBuilder sha=new StringBuilder();for(byte b:digest.digest())sha.append(String.format(Locale.ROOT,"%02x",b&255));
   complete=true;return new FolderWatcher.Snapshot(file,sha.toString());
  }finally{if(!complete){if(file.exists()&&!file.delete())throw new IOException("Preparation stopped. A temporary File Hub snapshot could not be removed.");if(!directory.delete())throw new IOException("Preparation stopped. A temporary File Hub folder could not be removed.");}}
 }
 public void discard(File file)throws Exception{
  File directory=file.getParentFile();
  if(!directory.getParentFile().equals(cache)||!directory.getName().matches("[a-f0-9-]{36}")||!cache.getCanonicalPath().equals(cache.getAbsolutePath())||!directory.getCanonicalPath().equals(directory.getAbsolutePath())||!file.getCanonicalPath().equals(file.getAbsolutePath()))throw new IOException("Temporary snapshot path changed. Originals were preserved.");
  if(file.exists()&&!file.delete())throw new IOException("File was sent, but its temporary phone snapshot could not be removed.");
  if(directory.exists()&&!directory.delete())throw new IOException("File was sent, but its temporary phone folder could not be removed.");
 }
}

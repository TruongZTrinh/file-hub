package com.personal.filehub;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;

public final class MainActivity extends Activity {
 private final Handler ui=new Handler(Looper.getMainLooper());
 private final ExecutorService worker=Executors.newFixedThreadPool(3);
 private LinearLayout body,devices,pairings,activity,devicesSection,sendSection,activitySection;
 private Button devicesTab,sendTab,activityTab,review;
 private String tab="Devices";
 private TextView status,addresses,folder,selection,error;
 private EditText address,text;
 private Spinner recipient;
 private Button toggle,sendFiles;
 private final List<String> peerIds=new ArrayList<>();
 private final List<File> selected=new CopyOnWriteArrayList<>();
 private String deviceSignature="",pairSignature="",jobSignature="";
 private volatile boolean live,importing,cancelImport;
 private int ink,muted,surface,border,accent,background;
 private final Runnable poll=new Runnable(){public void run(){if(!live)return;TransferEngine engine=TransferService.engine;if(engine==null){status.setText(TransferService.error.isEmpty()?"Transfers are off. Enable on your private network.":TransferService.error);toggle.setText("Enable transfers");toggle.setSelected(true);}else{worker.execute(()->{try{JSONObject state=engine.state();ui.post(()->{if(live)render(state);});}catch(Exception e){showError(e);}});}ui.postDelayed(this,900);}};
 @Override public void onCreate(Bundle saved){boolean dark=(getResources().getConfiguration().uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;setTheme(dark?android.R.style.Theme_Material_NoActionBar:android.R.style.Theme_Material_Light_NoActionBar);super.onCreate(saved);
  ink=Color.parseColor(dark?"#EDF2F7":"#21313D");muted=Color.parseColor(dark?"#B6C4D0":"#576879");surface=Color.parseColor(dark?"#202B35":"#FFFFFF");border=Color.parseColor(dark?"#465765":"#D4DDE5");accent=Color.parseColor(dark?"#FFBD6C":"#99500B");background=Color.parseColor(dark?"#17212A":"#F4F6F8");
  getWindow().setStatusBarColor(background);getWindow().setNavigationBarColor(background);if(!dark)getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  ScrollView scroll=new ScrollView(this);if(Build.VERSION.SDK_INT>=30){getWindow().setDecorFitsSystemWindows(false);scroll.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(0,insets.getSystemWindowInsetTop(),0,insets.getSystemWindowInsetBottom());return insets;});}scroll.setFillViewport(true);scroll.setBackgroundColor(background);body=new LinearLayout(this);body.setOrientation(LinearLayout.VERTICAL);body.setPadding(dp(20),dp(22),dp(20),dp(28));scroll.addView(body);
  body.addView(label("File Hub",27,true));body.addView(label("Your files. Next device.",20,true));body.addView(label("Direct transfers over your Wi-Fi or wired LAN.",15,false));
  toggle=button(body,"Enable transfers",()->{if(TransferService.engine!=null){stopService(new Intent(this,TransferService.class));deviceSignature="";devices.removeAllViews();pairings.removeAllViews();}else{if(TransferService.starting)return;if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},44);startForegroundService(new Intent(this,TransferService.class));status.setText("Starting secure local transfers...");}});
  LinearLayout local=card(body);status=label("Transfers are off. Enable on your private network.",15,false);local.addView(status);addresses=label("",15,true);local.addView(addresses);
  LinearLayout tabs=column(body);tabs.setOrientation(LinearLayout.HORIZONTAL);
  devicesTab=button(tabs,"Devices",()->setTab("Devices"));sendTab=button(tabs,"Send",()->setTab("Send"));activityTab=button(tabs,"Activity",()->setTab("Activity"));
  for(Button b:new Button[]{devicesTab,sendTab,activityTab})b.setLayoutParams(new LinearLayout.LayoutParams(0,-2,1));
  review=button(body,"Review incoming transfer",()->setTab("Activity"));review.setVisibility(View.GONE);
  LinearLayout receive=card(body);receive.setVisibility(View.GONE);button(body,"Receive folder settings",()->receive.setVisibility(receive.getVisibility()==View.GONE?View.VISIBLE:View.GONE));receive.addView(label("Receive here",19,true));folder=label(destinationLabel(),14,false);receive.addView(folder);button(receive,"Choose receive folder",()->{Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);pick.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION|Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);startActivityForResult(pick,12);});receive.addView(label("Approve each request. Verified files go to the folder you choose. Existing files are never overwritten.",14,false));
  LinearLayout nearby=card(body);devicesSection=nearby;nearby.addView(label("Devices",19,true));nearby.addView(label("Keep File Hub open on both devices on the same private network. Compare all code groups before pairing.",14,false));button(nearby,"Discover devices",()->act(()->require().discover()));devices=column(nearby);
  address=new EditText(this);address.setTextColor(ink);address.setHintTextColor(muted);address.setHint("192.168.1.5:53375");address.setSingleLine(true);address.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);nearby.addView(label("Connect by address",14,true));nearby.addView(address);button(nearby,"Connect",()->{String target=address.getText().toString().trim();act(()->require().connect(target));});
  pairings=column(body);body.removeView(pairings);body.addView(pairings,body.indexOfChild(nearby));
  LinearLayout send=card(body);sendSection=send;send.addView(label("Send files or text",19,true));send.addView(label("Choose a paired device",14,true));recipient=new Spinner(this);send.addView(recipient);selection=label("No files selected",14,false);send.addView(selection);button(send,"Choose files",()->{Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT);pick.setType("*/*");pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);pick.addCategory(Intent.CATEGORY_OPENABLE);pick.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);startActivityForResult(pick,11);});
  sendFiles=button(send,"Send selected files",()->{String id=recipientId();if(id!=null){List<File> files=new ArrayList<>(selected);act(()->{if(importing)throw new IOException("Wait for file preparation.");require().sendFiles(id,files);});}});
  button(send,"Cancel file preparation",()->{cancelImport=true;if(importing)selection.setText("Stopping file preparation...");});
  send.addView(label("Text or URL",14,true));text=new EditText(this);text.setTextColor(ink);text.setHintTextColor(muted);text.setHint("Paste text or a link");text.setMinLines(3);text.setGravity(Gravity.TOP);send.addView(text);button(send,"Send text",()->{String id=recipientId();String value=text.getText().toString();if(id!=null)act(()->{require().sendText(id,value);ui.post(()->text.setText(""));});});
  send.addView(label("Up to 100 files / 8 GiB each / 20 GiB per batch. File picks and incoming shares are copied to private temporary storage before sending. Keep both apps open during transfers.",13,false));
  LinearLayout activityCard=card(body);activitySection=activityCard;activityCard.addView(label("Transfer activity",19,true));activity=column(activityCard);activity.addView(label("Your transfers will appear here.",14,false));error=label("",14,true);error.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);error.setTextColor(dark?Color.parseColor("#FFB4AB"):Color.parseColor("#A12622"));body.addView(error);body.addView(label("Developed by TPT / Local first",12,false));
  body.removeView(tabs);tabs.setPadding(dp(12),dp(8),dp(12),dp(12));tabs.setBackgroundColor(surface);
  LinearLayout shell=new LinearLayout(this);shell.setOrientation(LinearLayout.VERTICAL);shell.setBackgroundColor(background);scroll.setOnApplyWindowInsetsListener(null);
  shell.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));shell.addView(tabs,new LinearLayout.LayoutParams(-1,-2));
  if(Build.VERSION.SDK_INT>=30)shell.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(0,insets.getSystemWindowInsetTop(),0,insets.getSystemWindowInsetBottom());return insets;});
  setContentView(shell);worker.execute(this::cleanExpiredCopies);setTab("Devices");handleShare(getIntent());
 }
 private void setTab(String value){tab=value;if(devicesSection==null||sendSection==null||activitySection==null)return;devicesSection.setVisibility(value.equals("Devices")?View.VISIBLE:View.GONE);sendSection.setVisibility(value.equals("Send")?View.VISIBLE:View.GONE);activitySection.setVisibility(value.equals("Activity")?View.VISIBLE:View.GONE);devicesTab.setSelected(value.equals("Devices"));sendTab.setSelected(value.equals("Send"));activityTab.setSelected(value.equals("Activity"));}
 private int dp(int x){return Math.round(x*getResources().getDisplayMetrics().density);}
 private TextView label(String value,int size,boolean bold){TextView t=new TextView(this);t.setText(value);t.setTextSize(size);t.setTextColor(bold?ink:muted);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);t.setPadding(0,dp(4),0,dp(7));return t;}
 private LinearLayout column(LinearLayout parent){LinearLayout c=new LinearLayout(this);c.setOrientation(LinearLayout.VERTICAL);parent.addView(c,new LinearLayout.LayoutParams(-1,-2));return c;}
 private LinearLayout card(LinearLayout parent){LinearLayout c=new LinearLayout(this);c.setOrientation(LinearLayout.VERTICAL);c.setPadding(dp(18),dp(15),dp(18),dp(16));GradientDrawable shape=new GradientDrawable();shape.setColor(surface);shape.setCornerRadius(dp(12));shape.setStroke(dp(1),border);c.setBackground(shape);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(18);parent.addView(c,p);return c;}
 private Button button(LinearLayout parent,String title,Runnable action){Button b=new Button(this);b.setText(title);b.setTextColor(accent);b.setAllCaps(false);b.setMinHeight(dp(48));b.setElevation(0);b.setPadding(dp(12),dp(8),dp(12),dp(8));
  android.graphics.drawable.StateListDrawable states=new android.graphics.drawable.StateListDrawable();
  GradientDrawable chosen=new GradientDrawable();chosen.setColor(accent);chosen.setCornerRadius(dp(8));chosen.setStroke(dp(1),accent);
  GradientDrawable normal=new GradientDrawable();normal.setColor(surface);normal.setCornerRadius(dp(8));normal.setStroke(dp(1),border);
  states.addState(new int[]{android.R.attr.state_selected},chosen);states.addState(new int[]{},normal);
  b.setBackground(new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf((accent&0xffffff)|0x22000000),states,null));
  int selectedInk=accent==Color.parseColor("#FFBD6C")?Color.parseColor("#21313D"):Color.WHITE;
  b.setTextColor(new android.content.res.ColorStateList(new int[][]{new int[]{-android.R.attr.state_enabled},new int[]{android.R.attr.state_selected},new int[]{}},new int[]{muted,selectedInk,ink}));
  b.setSelected(title.equals("Send selected files")||title.equals("Send text")||title.equals("Codes match")||title.startsWith("Accept ")||title.equals("Connect")||title.equals("Enable transfers"));
  b.setOnClickListener(v->action.run());LinearLayout.LayoutParams bp=new LinearLayout.LayoutParams(-1,-2);bp.topMargin=dp(8);parent.addView(b,bp);return b;}
 private interface Action {void run()throws Exception;}
 private void act(Action action){error.setText("");worker.execute(()->{try{action.run();}catch(Exception e){showError(e);}});}
 private TransferEngine require()throws Exception{TransferEngine e=TransferService.engine;if(e==null)throw new IOException("Enable transfers first.");return e;}
 private void showError(Exception e){ui.post(()->{if(!isFinishing())error.setText(e.getMessage()==null?"Transfer failed.":e.getMessage());});}
 private String recipientId(){int at=recipient.getSelectedItemPosition();if(at<0||at>=peerIds.size()){error.setText("Pair with a device and choose it first.");return null;}return peerIds.get(at);}
 private String destinationLabel(){String value=new AndroidStore(this).destination();if(value.isEmpty())return "Choose a folder before accepting files.";try{Uri tree=Uri.parse(value);String id=android.provider.DocumentsContract.getTreeDocumentId(tree);if("com.android.externalstorage.documents".equals(tree.getAuthority())&&id.startsWith("primary:"))return "Internal storage / "+id.substring(8);Uri doc=android.provider.DocumentsContract.buildDocumentUriUsingTree(tree,id);try(Cursor c=getContentResolver().query(doc,new String[]{android.provider.DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){if(c!=null&&c.moveToFirst())return c.getString(0);}}catch(Exception ignored){}return "Selected folder. Choose again if access has expired.";}
 private void render(JSONObject state){try{
  toggle.setText("Turn transfers off");toggle.setSelected(false);status.setText(state.getString("notice"));JSONArray ips=state.getJSONArray("addresses");StringBuilder lines=new StringBuilder(state.getJSONObject("device").getString("name"));for(int i=0;i<ips.length();i++)lines.append("\n").append(ips.getString(i));addresses.setText(lines);folder.setText(destinationLabel());
  JSONArray peers=state.getJSONArray("peers"),nearby=state.getJSONArray("nearby");String ds=peers.toString()+nearby.toString();if(!ds.equals(deviceSignature)){deviceSignature=ds;devices.removeAllViews();int selectedAt=recipient.getSelectedItemPosition();String old=selectedAt>=0&&selectedAt<peerIds.size()?peerIds.get(selectedAt):null;peerIds.clear();List<String> names=new ArrayList<>();Set<String> known=new HashSet<>();
   for(int i=0;i<peers.length();i++){JSONObject d=peers.getJSONObject(i);String id=d.getString("fingerprint"),name=d.getString("name");known.add(id);peerIds.add(id);names.add(name+" / "+id.substring(0,8));devices.addView(label(name+" / Paired",16,true));button(devices,"Forget "+name,()->new AlertDialog.Builder(this).setTitle("Forget device?").setMessage("This removes its transfer access. Pair again to reconnect.").setNegativeButton("Cancel",null).setPositiveButton("Forget",(x,y)->act(()->require().forget(id))).show());}
   for(int i=0;i<nearby.length();i++){JSONObject d=nearby.getJSONObject(i);String id=d.getString("fingerprint");if(known.contains(id))continue;String name=d.getString("name");devices.addView(label(name+" / Not paired",16,true));button(devices,"Pair with "+name,()->act(()->require().pair(id)));}
   if(peers.length()==0&&nearby.length()==0)devices.addView(label("Looking for your devices. You can also connect by address.",14,false));
   if(names.isEmpty())names.add("No paired devices");ArrayAdapter<String> adapter=new ArrayAdapter<>(this,android.R.layout.simple_spinner_item,names);adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);recipient.setAdapter(adapter);if(old!=null&&peerIds.contains(old))recipient.setSelection(peerIds.indexOf(old));
  }
  JSONArray pairs=state.getJSONArray("pairs");String ps=pairs.toString();if(!ps.equals(pairSignature)){pairSignature=ps;pairings.removeAllViews();for(int i=0;i<pairs.length();i++){JSONObject p=pairs.getJSONObject(i);String id=p.getString("id");LinearLayout c=card(pairings);c.addView(label("Compare codes: "+p.getJSONObject("device").getString("name"),18,true));TextView code=label(p.getString("code"),26,true);code.setTextColor(accent);c.addView(code);c.addView(label("Confirm only when all three groups match on both devices.",14,false));if(p.optBoolean("approved"))c.addView(label("Confirmed here. Waiting for the other device...",14,false));else button(c,"Codes match",()->act(()->require().confirmPair(id,true)));button(c,"Reject pairing",()->act(()->require().confirmPair(id,false)));}}
  JSONArray jobs=state.getJSONArray("jobs");int waiting=0;for(int x=0;x<jobs.length();x++){JSONObject j=jobs.getJSONObject(x);if(j.optString("direction").equals("in")&&j.optString("status").equals("waiting"))waiting++;}review.setVisibility(waiting>0?View.VISIBLE:View.GONE);review.setText("Review incoming transfer ("+waiting+")");activityTab.setText(waiting>0?"Activity ("+waiting+")":"Activity");String js=jobs.toString();if(!js.equals(jobSignature)){jobSignature=js;activity.removeAllViews();if(jobs.length()==0)activity.addView(label("Your transfers will appear here.",14,false));for(int i=0;i<Math.min(100,jobs.length());i++){
    JSONObject j=jobs.getJSONObject(i);String id=j.getString("id"),status=j.getString("status");boolean incoming=j.getString("direction").equals("in"),active=status.equals("waiting")||status.equals("ready")||status.equals("transferring");JSONObject payload=j.getJSONObject("offer");JSONArray files=payload.getJSONArray("files");LinearLayout c=card(activity);c.addView(label((incoming?"From ":"To ")+j.getString("peer"),17,true));c.addView(label(status.equals("complete")?"Verified and complete":status,14,true));c.addView(label(new java.text.SimpleDateFormat("dd MMM yyyy, HH:mm",Locale.getDefault()).format(new Date(j.getLong("date"))),12,false));
    for(int k=0;k<files.length();k++){JSONObject f=files.getJSONObject(k);c.addView(label(f.getString("name")+" / "+formatBytes(f.getLong("size")),14,false));}
    if(payload.has("text")){TextView shared=label(payload.getString("text"),15,false);shared.setTextIsSelectable(true);c.addView(shared);if(incoming&&status.equals("complete")&&!payload.getString("text").equals("[Text not retained in history]"))button(c,"Copy received text",()->{android.content.ClipboardManager cm=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);cm.setPrimaryClip(ClipData.newPlainText("File Hub",payload.optString("text")));Toast.makeText(this,"Text copied",Toast.LENGTH_SHORT).show();});}
    long total=j.optLong("total"),sent=j.optLong("bytes");if(active&&total>0){ProgressBar progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);progress.setMax(100);progress.setProgress((int)Math.min(100,sent*100/total));c.addView(progress);c.addView(label(formatBytes(sent)+" / "+formatBytes(total),13,false));}
    if(!j.optString("error").isEmpty())c.addView(label(j.getString("error"),14,true));JSONArray saved=j.optJSONArray("saved");if(saved!=null&&saved.length()>0)c.addView(label("Saved "+saved.length()+" verified file(s). Completed files are kept if the rest fails.",13,false));
    if(incoming&&status.equals("waiting")){button(c,files.length()>0?"Accept files":"Accept text",()->act(()->require().approve(id,true)));button(c,"Decline",()->act(()->require().approve(id,false)));}if(active)button(c,"Cancel transfer",()->act(()->require().cancel(id)));if(!incoming&&!active&&!status.equals("complete"))button(c,"Retry transfer",()->act(()->require().retry(id)));
   }}
 }catch(Exception e){showError(e);}}
 private static String formatBytes(long n){if(n<1024)return n+" B";if(n<1024L*1024)return String.format(Locale.ROOT,"%.1f KiB",n/1024.0);if(n<1024L*1024*1024)return String.format(Locale.ROOT,"%.1f MiB",n/(1024.0*1024));return String.format(Locale.ROOT,"%.2f GiB",n/(1024.0*1024*1024));}
 @Override protected void onResume(){super.onResume();live=true;ui.post(poll);}
 @Override protected void onPause(){live=false;ui.removeCallbacks(poll);super.onPause();}
 @Override protected void onDestroy(){live=false;ui.removeCallbacks(poll);worker.shutdown();super.onDestroy();}
 @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);handleShare(intent);}
 private void handleShare(Intent intent){if(intent==null)return;String action=intent.getAction();if(!Intent.ACTION_SEND.equals(action)&&!Intent.ACTION_SEND_MULTIPLE.equals(action))return;
  try {ArrayList<Uri> uris=new ArrayList<>();if(Intent.ACTION_SEND_MULTIPLE.equals(action)){ArrayList<Uri> list=intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);if(list!=null)uris.addAll(list);}else{Uri uri=intent.getParcelableExtra(Intent.EXTRA_STREAM);if(uri!=null)uris.add(uri);}
  setTab("Send");if(!uris.isEmpty())prepare(uris);else{CharSequence shared=intent.getCharSequenceExtra(Intent.EXTRA_TEXT);if(shared!=null){String value=shared.toString();if(value.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=32768)text.setText(value);else error.setText("Shared text exceeds 32 KiB.");}}
  }catch(Exception e){showError(new IOException("Unsupported shared content."));}
  setIntent(new Intent(this,MainActivity.class));
 }
 @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(result!=RESULT_OK||data==null)return;if(request==12){try{AndroidStore.setDestination(this,data.getData(),data.getFlags());folder.setText(destinationLabel());}catch(Exception e){showError(e);}return;}if(request==11){ArrayList<Uri> uris=new ArrayList<>();if(data.getClipData()!=null){ClipData clips=data.getClipData();for(int i=0;i<clips.getItemCount();i++)uris.add(clips.getItemAt(i).getUri());}else if(data.getData()!=null)uris.add(data.getData());prepare(uris);}}
 private void cleanExpiredCopies(){
  if(TransferService.engine!=null||TransferService.starting)return;
  try{File base=getCacheDir().getCanonicalFile();File[] dirs=base.listFiles();if(dirs==null)return;long older=System.currentTimeMillis()-48L*60*60*1000;
   for(File dir:dirs){if(!dir.getName().matches("outgoing-[a-f0-9-]{36}")||dir.lastModified()>older||!dir.isDirectory()||!dir.getCanonicalPath().equals(dir.getAbsolutePath()))continue;File[] files=dir.listFiles();if(files==null||files.length>100)continue;for(File f:files)if(f.isFile()&&f.getCanonicalPath().equals(f.getAbsolutePath()))f.delete();dir.delete();}
  }catch(Exception ignored){}
 }
 private void prepare(List<Uri> uris){if(importing){error.setText("File preparation is already running.");return;}if(uris.isEmpty()||uris.size()>100){error.setText("Choose 1-100 files.");return;}importing=true;cancelImport=false;sendFiles.setEnabled(false);selection.setText("Preparing selected files...");error.setText("");
  worker.execute(()->{File staging=new File(getCacheDir(),"outgoing-"+UUID.randomUUID());List<File> ready=new ArrayList<>();try{staging=staging.getCanonicalFile();if(!staging.mkdir())throw new IOException("Cannot create private send cache.");Set<String> names=new HashSet<>();long total=0;for(Uri uri:uris){if(cancelImport)throw new IOException("Preparation cancelled.");if(uri==null||!"content".equals(uri.getScheme()))throw new IOException("Share files through an authorized content provider.");String name=null;long known=-1;try(Cursor c=getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null)){if(c!=null&&c.moveToFirst()){name=c.getString(0);if(!c.isNull(1))known=c.getLong(1);}}TransferEngine.filename(name);if(!names.add(name.toLowerCase(Locale.ROOT)))throw new IOException("Duplicate filenames. Send them in separate batches.");if(known>TransferEngine.MAX_FILE||(known>=0&&total+known>TransferEngine.MAX_TOTAL))throw new IOException("File or batch exceeds transfer limits.");if(known>=0&&getCacheDir().getUsableSpace()<known+16L*1024*1024)throw new IOException("Not enough free space to prepare the selected files.");File file=new File(staging,name);if(!file.createNewFile())throw new IOException("Send cache conflict.");long count=0;try(InputStream in=getContentResolver().openInputStream(uri);FileOutputStream out=new FileOutputStream(file)){if(in==null)throw new IOException("Cannot open selected file.");byte[] b=new byte[65536];int n;while((n=in.read(b))!=-1){if(cancelImport||Thread.currentThread().isInterrupted())throw new IOException("Preparation interrupted.");count+=n;total+=n;if((count%(16L*1024*1024))<n&&getCacheDir().getUsableSpace()<16L*1024*1024)throw new IOException("Not enough device space to prepare these files.");if(count>TransferEngine.MAX_FILE||total>TransferEngine.MAX_TOTAL)throw new IOException("File or batch exceeds transfer limits.");out.write(b,0,n);}out.getFD().sync();}ready.add(file);}
    selected.clear();selected.addAll(ready);StringBuilder summary=new StringBuilder(ready.size()+" file(s) ready to send");for(int i=0;i<Math.min(5,ready.size());i++)summary.append("\n").append(ready.get(i).getName());if(ready.size()>5)summary.append("\n+ ").append(ready.size()-5).append(" more");String review=summary.toString();ui.post(()->selection.setText(review));
   }catch(Exception e){File[] files=staging.listFiles();if(files!=null)for(File f:files)f.delete();staging.delete();showError(e);ui.post(()->selection.setText(selected.isEmpty()?"No files selected":selected.size()+" previous file(s) still selected"));}
   finally{importing=false;ui.post(()->sendFiles.setEnabled(true));}
  });
 }
}

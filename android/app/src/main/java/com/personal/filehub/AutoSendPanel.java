package com.personal.filehub;

import android.app.Activity;
import android.content.*;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import java.util.*;
import java.util.function.Consumer;
import org.json.*;

/** Compact native setup panel; draft values survive collapse and Activity recreation. */
final class AutoSendPanel extends LinearLayout {
 static final int PICK_SOURCE=14;
 private final Activity activity;
 private final int ink,muted,accent,surface,border;
 private final Consumer<String> failure,feedback;
 private final SharedPreferences drafts;
 private final LinearLayout details;
 private final TextView status,source,empty;
 private final Button choose,toggle,retry;
 private final Spinner recipient;
 private final List<String> ids=new ArrayList<>();
 private String scope,label,peer,lastError="",peerSignature="";
 private boolean busy,updating;
 AutoSendPanel(Activity activity,int ink,int muted,int accent,int surface,int border,Consumer<String> failure,Consumer<String> feedback){
  super(activity);this.activity=activity;this.ink=ink;this.muted=muted;this.accent=accent;this.surface=surface;this.border=border;this.failure=failure;this.feedback=feedback;
  drafts=activity.getSharedPreferences("watch-folder-draft-v1",0);scope=drafts.getString("scope","");label=drafts.getString("label","");peer=drafts.getString("peer","");
  setOrientation(VERTICAL);setPadding(dp(18),dp(15),dp(18),dp(16));GradientDrawable shape=new GradientDrawable();shape.setColor(surface);shape.setCornerRadius(dp(12));shape.setStroke(dp(1),border);setBackground(shape);
  text(this,"Automatic sending",19,true);
  status=text(this,"Enable transfers to watch a source folder.",14,false);status.setLines(2);status.setEllipsize(TextUtils.TruncateAt.END);
  details=new LinearLayout(activity);details.setOrientation(VERTICAL);details.setVisibility(GONE);
  button(this,"Folder and PC settings",()->details.setVisibility(details.getVisibility()==GONE?VISIBLE:GONE));addView(details);
  text(details,"Source folder",14,true);source=text(details,label.isEmpty()?"No source folder selected":label,14,false);source.setMaxLines(2);source.setEllipsize(TextUtils.TruncateAt.MIDDLE);
  choose=button(details,"Choose source folder",()->{Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);pick.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION|Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);activity.startActivityForResult(pick,PICK_SOURCE);});
  text(details,"Receiving PC",14,true);recipient=new Spinner(activity);recipient.setMinimumHeight(dp(48));details.addView(recipient,new LayoutParams(-1,-2));
  recipient.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){public void onNothingSelected(AdapterView<?> parent){}public void onItemSelected(AdapterView<?> parent,View view,int position,long id){if(!updating&&position>=0&&position<ids.size()){peer=ids.get(position);saveDraft();refresh();}}});
  empty=text(details,"Pair with your PC first.",14,false);
  text(details,"New files directly in this folder are sent while transfers are enabled. Existing files are left out when you first start. Originals stay on this phone.",14,false);
  toggle=button(this,"Start automatic sending",this::toggle);
  retry=button(this,"Retry now",()->{AutoSendManager manager=TransferService.autoSend;if(manager!=null){busy=true;refresh();manager.retry(done("Automatic sending will retry."));}});retry.setVisibility(GONE);
 }
 private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
 private TextView text(LinearLayout parent,String value,int size,boolean bold){TextView v=new TextView(activity);v.setText(value);v.setTextSize(size);v.setTextColor(bold?ink:muted);if(bold)v.setTypeface(null,Typeface.BOLD);v.setPadding(0,dp(4),0,dp(7));parent.addView(v);return v;}
 private Button button(LinearLayout parent,String title,Runnable action){Button b=new Button(activity);b.setText(title);b.setAllCaps(false);b.setTextColor(ink);b.setMinHeight(dp(48));b.setPadding(dp(12),dp(8),dp(12),dp(8));b.setElevation(0);GradientDrawable shape=new GradientDrawable();shape.setColor(surface);shape.setCornerRadius(dp(8));shape.setStroke(dp(1),border);b.setBackground(new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf((accent&0xffffff)|0x22000000),shape,null));b.setOnClickListener(v->action.run());LayoutParams params=new LayoutParams(-1,-2);params.topMargin=dp(8);parent.addView(b,params);return b;}
 private void saveDraft(){drafts.edit().putString("scope",scope).putString("label",label).putString("peer",peer).apply();}
 void picked(Uri tree,int flags){try{scope=AndroidWatchSource.grant(activity,tree,flags);label=AndroidWatchSource.label(activity,scope);saveDraft();source.setText(label);details.setVisibility(VISIBLE);feedback.accept("Source folder selected.");refresh();}catch(Exception e){failure.accept(e.getMessage()==null?"Cannot access this source folder.":e.getMessage());}}
 void updatePeers(JSONArray peers)throws Exception{
  StringBuilder signature=new StringBuilder();for(int i=0;i<peers.length();i++)signature.append(peers.getJSONObject(i).getString("fingerprint")).append(peers.getJSONObject(i).getString("name"));
  if(signature.toString().equals(peerSignature))return;peerSignature=signature.toString();ids.clear();List<String> names=new ArrayList<>();for(int i=0;i<peers.length();i++){JSONObject device=peers.getJSONObject(i);ids.add(device.getString("fingerprint"));names.add(device.getString("name"));}
  if(names.isEmpty())names.add("No paired PCs");updating=true;ArrayAdapter<String> adapter=new ArrayAdapter<>(activity,android.R.layout.simple_spinner_item,names);adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);recipient.setAdapter(adapter);if(ids.contains(peer))recipient.setSelection(ids.indexOf(peer));else if(!ids.isEmpty()){peer=ids.get(0);saveDraft();}updating=false;refresh();
 }
 private AutoSendManager.Completion done(String message){return error->activity.runOnUiThread(()->{if(activity.isFinishing()||activity.isDestroyed())return;busy=false;if(error!=null)failure.accept(error.getMessage()==null?"Automatic sending failed. Check the folder and receiving PC.":error.getMessage());else feedback.accept(message);refresh();});}
 private void toggle(){
  AutoSendManager manager=TransferService.autoSend;if(manager==null)return;
  try{JSONObject state=manager.state();busy=true;refresh();if(state.optBoolean("enabled"))manager.pause(done("Automatic sending paused."));else if(state.optBoolean("configured")&&state.optString("scope").equals(scope)&&state.optString("peer").equals(peer))manager.resume(done("Automatic sending resumed."));else manager.start(scope,label,peer,done("Automatic sending started. New files will be sent to your PC."));}
  catch(Exception e){busy=false;failure.accept("Cannot update automatic sending. Enable transfers and try again.");refresh();}
 }
 void refresh(){
  try{AutoSendManager manager=TransferService.autoSend;JSONObject state=manager==null?new JSONObject():manager.state();
   if(scope.isEmpty()&&state.optBoolean("configured")){scope=state.optString("scope");label=state.optString("label");peer=state.optString("peer");if(ids.contains(peer)){updating=true;recipient.setSelection(ids.indexOf(peer));updating=false;}saveDraft();}
   boolean active=state.optBoolean("enabled"),configured=state.optBoolean("configured");
   status.setText(manager==null?(TransferService.engine==null?"Enable transfers to watch a source folder.":"Automatic sending is unavailable. Check phone storage and restart transfers."):state.optString("status","Choose a source folder and a paired PC.")+(configured?"\n"+state.optInt("sent")+" sent / "+state.optInt("pending")+" queued":""));
   source.setText(label.isEmpty()?"No source folder selected":label);choose.setEnabled(manager!=null&&!busy&&!active);recipient.setEnabled(manager!=null&&!busy&&!active&&!ids.isEmpty());recipient.setVisibility(ids.isEmpty()?GONE:VISIBLE);empty.setVisibility(ids.isEmpty()?VISIBLE:GONE);
   toggle.setText(busy?"Updating automatic sending…":active?"Pause automatic sending":configured&&state.optString("scope").equals(scope)&&state.optString("peer").equals(peer)?"Resume automatic sending":"Start automatic sending");toggle.setEnabled(!busy&&manager!=null&&(active||!scope.isEmpty()&&ids.contains(peer)));
   String error=state.optString("error","");retry.setVisibility(!error.isEmpty()&&configured?VISIBLE:GONE);retry.setEnabled(!busy&&manager!=null);
   if(!error.equals(lastError)){lastError=error;if(!error.isEmpty())failure.accept(error);}
  }catch(Exception e){status.setText("Automatic sending is unavailable. Enable transfers and try again.");}
 }
}

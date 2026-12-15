package com.personal.filehub;

import java.io.IOException;
import org.json.JSONObject;
import org.json.JSONTokener;

/** QR codes locate a peer; the existing two-sided code review still grants trust. */
public final class PairingQr {
 public final String address, fingerprint;
 public final long expires;
 private PairingQr(String address, String fingerprint, long expires) {
  this.address=address; this.fingerprint=fingerprint; this.expires=expires;
 }
 public static PairingQr parse(String text, long now) throws Exception {
  if(text==null||text.length()>512)throw new IOException("This is not a File Hub pairing QR code.");
  JSONObject data;
  try {JSONTokener input=new JSONTokener(text);Object value=input.nextValue();if(!(value instanceof JSONObject)||input.nextClean()!=0)throw new IOException();data=(JSONObject)value;}catch(Exception e){throw new IOException("This is not a File Hub pairing QR code.");}
  if(data.length()!=4||!"filehub-pair/1".equals(data.opt("protocol"))||
     !(data.opt("address") instanceof String)||!(data.opt("fingerprint") instanceof String)||
     !(data.opt("expires") instanceof Number))throw new IOException("This is not a supported File Hub pairing QR code.");
  String address=data.getString("address"),fingerprint=data.getString("fingerprint");
  if(!address.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}:[0-9]{4,5}"))throw new IOException("QR code contains an invalid network address.");
  String[] parts=address.split(":");
  TransferEngine.lan(parts[0]);
  for(String part:parts[0].split("\\."))if(!Integer.toString(Integer.parseInt(part)).equals(part))throw new IOException("QR code contains an invalid network address.");
  int port=Integer.parseInt(parts[1]);
  if(port<1024||port>65535||!fingerprint.matches("[a-f0-9]{64}"))throw new IOException("QR code contains an invalid device identity or port.");
  long expires=data.getLong("expires");
  if(data.getDouble("expires")!=expires||expires<=now||expires>now+5*60*1000L)
   throw new IOException("Pairing QR code expired or device clocks differ. Show a new code and check both clocks.");
  return new PairingQr(address,fingerprint,expires);
 }
}

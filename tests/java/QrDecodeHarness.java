import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import com.personal.filehub.PairingQr;
import java.awt.image.BufferedImage;
import java.io.File;
import javax.imageio.ImageIO;

/** Exercises the actual ZXing decoder and Android payload parser against a rendered PNG. */
public final class QrDecodeHarness {
 public static void main(String[] args)throws Exception{
  BufferedImage image=ImageIO.read(new File(args[0]));
  int width=image.getWidth(),height=image.getHeight();
  int[] pixels=image.getRGB(0,0,width,height,null,0,width);
  String payload=new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(width,height,pixels)))).getText();
  PairingQr.parse(payload,System.currentTimeMillis());
  System.out.println(payload);
 }
}

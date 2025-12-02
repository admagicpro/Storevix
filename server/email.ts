import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: parseInt(process.env.SMTP_PORT || "587"),
  secure: process.env.SMTP_SECURE === "true",
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export async function sendOtpEmail(email: string, otp: string): Promise<boolean> {
  try {
    const mailOptions = {
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: email,
      subject: "Your Storevix Login Code",
      html: `
        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
          <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="color: #6366f1; font-size: 28px; margin: 0;">Storevix</h1>
            <p style="color: #64748b; font-size: 14px; margin-top: 5px;">Profit Dashboard for Shopify</p>
          </div>
          
          <div style="background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%); border-radius: 16px; padding: 30px; text-align: center;">
            <h2 style="color: #1e293b; font-size: 20px; margin: 0 0 10px 0;">Your verification code</h2>
            <p style="color: #64748b; font-size: 14px; margin: 0 0 25px 0;">Enter this code to sign in to your account</p>
            
            <div style="background: #fff; border: 2px dashed #e2e8f0; border-radius: 12px; padding: 20px; margin: 0 auto; max-width: 280px;">
              <span style="font-size: 36px; font-weight: 700; letter-spacing: 8px; color: #6366f1; font-family: monospace;">${otp}</span>
            </div>
            
            <p style="color: #94a3b8; font-size: 12px; margin-top: 25px;">
              This code expires in 10 minutes. Don't share it with anyone.
            </p>
          </div>
          
          <div style="text-align: center; margin-top: 30px; padding-top: 20px; border-top: 1px solid #e2e8f0;">
            <p style="color: #94a3b8; font-size: 12px; margin: 0;">
              If you didn't request this code, you can safely ignore this email.
            </p>
          </div>
        </div>
      `,
      text: `Your Storevix verification code is: ${otp}\n\nThis code expires in 10 minutes. Don't share it with anyone.\n\nIf you didn't request this code, you can safely ignore this email.`,
    };

    await transporter.sendMail(mailOptions);
    console.log(`[email] OTP sent to ${email}`);
    return true;
  } catch (error) {
    console.error("[email] Failed to send OTP:", error);
    return false;
  }
}

export function generateOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

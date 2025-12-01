import { Link } from "wouter";
import { ArrowLeft, Mail, Phone, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";

function PolicyLayout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center gap-4">
          <Link href="/">
            <Button variant="ghost" size="icon" data-testid="button-back">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary via-purple-500 to-pink-500 flex items-center justify-center shadow-md">
              <span className="text-white font-bold text-sm">S</span>
            </div>
            <span className="font-bold font-display">Storevix</span>
          </div>
        </div>
      </header>
      
      <main className="max-w-4xl mx-auto px-4 py-8 md:py-12">
        <h1 className="text-3xl md:text-4xl font-bold font-display mb-8" data-testid="policy-title">{title}</h1>
        <div className="prose prose-neutral dark:prose-invert max-w-none">
          {children}
        </div>
      </main>
      
      <PolicyFooter />
    </div>
  );
}

function PolicyFooter() {
  return (
    <footer className="border-t border-border bg-card/50 mt-12">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex flex-wrap gap-4 justify-center text-sm text-muted-foreground">
          <Link href="/refund-policy" className="hover:text-foreground transition-colors" data-testid="link-refund">Cancellation & Refunds</Link>
          <span className="text-border">|</span>
          <Link href="/terms" className="hover:text-foreground transition-colors" data-testid="link-terms">Terms & Conditions</Link>
          <span className="text-border">|</span>
          <Link href="/shipping-policy" className="hover:text-foreground transition-colors" data-testid="link-shipping">Shipping</Link>
          <span className="text-border">|</span>
          <Link href="/privacy-policy" className="hover:text-foreground transition-colors" data-testid="link-privacy">Privacy</Link>
          <span className="text-border">|</span>
          <Link href="/contact" className="hover:text-foreground transition-colors" data-testid="link-contact">Contact Us</Link>
        </div>
        <p className="text-center text-xs text-muted-foreground mt-4">
          &copy; {new Date().getFullYear()} Storevix. All rights reserved.
        </p>
      </div>
    </footer>
  );
}

export function RefundPolicy() {
  return (
    <PolicyLayout title="Cancellation & Refund Policy">
      <p className="text-muted-foreground text-lg mb-6">Last updated: {new Date().toLocaleDateString('en-IN', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
      
      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">1. Subscription Cancellation</h2>
        <p className="mb-4">
          You may cancel your Storevix subscription at any time through your account settings. Upon cancellation:
        </p>
        <ul className="list-disc pl-6 space-y-2 mb-4">
          <li>Your subscription will remain active until the end of your current billing period</li>
          <li>You will retain access to all features until the subscription expires</li>
          <li>No partial refunds will be issued for unused portions of the billing period</li>
          <li>Your data will be retained for 30 days after cancellation</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">2. Refund Policy</h2>
        <p className="mb-4">
          We offer refunds under the following circumstances:
        </p>
        <ul className="list-disc pl-6 space-y-2 mb-4">
          <li><strong>14-Day Money-Back Guarantee:</strong> New subscribers can request a full refund within 14 days of their first payment if they are not satisfied with the service</li>
          <li><strong>Technical Issues:</strong> If persistent technical issues prevent you from using the service and our support team cannot resolve them within 7 business days</li>
          <li><strong>Billing Errors:</strong> In case of duplicate charges or incorrect billing amounts</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">3. How to Request a Refund</h2>
        <p className="mb-4">
          To request a refund, please contact our support team at <a href="mailto:support@storevix.com" className="text-primary hover:underline">support@storevix.com</a> with:
        </p>
        <ul className="list-disc pl-6 space-y-2 mb-4">
          <li>Your registered email address</li>
          <li>Transaction ID or invoice number</li>
          <li>Reason for the refund request</li>
        </ul>
        <p>Refund requests are typically processed within 5-7 business days. Approved refunds will be credited to the original payment method.</p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">4. Non-Refundable Items</h2>
        <ul className="list-disc pl-6 space-y-2">
          <li>Subscriptions after the 14-day money-back guarantee period</li>
          <li>Custom development or integration work</li>
          <li>Third-party services or add-ons</li>
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-semibold mb-4">5. Contact Us</h2>
        <p>
          For any questions about our cancellation and refund policy, please contact us at <a href="mailto:support@storevix.com" className="text-primary hover:underline">support@storevix.com</a>
        </p>
      </section>
    </PolicyLayout>
  );
}

export function TermsAndConditions() {
  return (
    <PolicyLayout title="Terms and Conditions">
      <p className="text-muted-foreground text-lg mb-6">Last updated: {new Date().toLocaleDateString('en-IN', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
      
      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">1. Acceptance of Terms</h2>
        <p className="mb-4">
          By accessing and using Storevix ("the Service"), you accept and agree to be bound by these Terms and Conditions. If you do not agree to these terms, please do not use our service.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">2. Description of Service</h2>
        <p className="mb-4">
          Storevix is a profit analytics dashboard for Shopify store owners. The service provides:
        </p>
        <ul className="list-disc pl-6 space-y-2 mb-4">
          <li>Order synchronization with Shopify</li>
          <li>Profit and loss calculations</li>
          <li>Cost management (COGS, shipping, advertising)</li>
          <li>Analytics and reporting</li>
          <li>CSV import for status updates</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">3. Account Registration</h2>
        <p className="mb-4">
          To use Storevix, you must:
        </p>
        <ul className="list-disc pl-6 space-y-2">
          <li>Provide accurate and complete registration information</li>
          <li>Maintain the security of your account credentials</li>
          <li>Notify us immediately of any unauthorized access</li>
          <li>Be at least 18 years of age or have parental consent</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">4. Subscription and Payment</h2>
        <ul className="list-disc pl-6 space-y-2">
          <li>Subscription fees are billed in advance on a monthly basis</li>
          <li>All fees are non-refundable except as stated in our Refund Policy</li>
          <li>We reserve the right to modify pricing with 30 days notice</li>
          <li>Failure to pay may result in suspension of service</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">5. User Responsibilities</h2>
        <p className="mb-4">You agree not to:</p>
        <ul className="list-disc pl-6 space-y-2">
          <li>Use the service for any unlawful purpose</li>
          <li>Attempt to gain unauthorized access to any part of the service</li>
          <li>Interfere with the proper working of the service</li>
          <li>Share your account credentials with third parties</li>
          <li>Upload malicious code or content</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">6. Intellectual Property</h2>
        <p>
          All content, features, and functionality of Storevix are owned by us and are protected by international copyright, trademark, and other intellectual property laws.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">7. Limitation of Liability</h2>
        <p className="mb-4">
          To the maximum extent permitted by law, Storevix shall not be liable for any indirect, incidental, special, consequential, or punitive damages resulting from your use of the service.
        </p>
        <p>
          We do not guarantee the accuracy of profit calculations and recommend verifying important financial decisions independently.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">8. Termination</h2>
        <p>
          We may terminate or suspend your account at any time for violations of these terms. Upon termination, your right to use the service will cease immediately.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">9. Governing Law</h2>
        <p>
          These terms shall be governed by and construed in accordance with the laws of India. Any disputes shall be subject to the exclusive jurisdiction of the courts in Mumbai, Maharashtra.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-semibold mb-4">10. Contact</h2>
        <p>
          For questions about these Terms, contact us at <a href="mailto:legal@storevix.com" className="text-primary hover:underline">legal@storevix.com</a>
        </p>
      </section>
    </PolicyLayout>
  );
}

export function ShippingPolicy() {
  return (
    <PolicyLayout title="Shipping Policy">
      <p className="text-muted-foreground text-lg mb-6">Last updated: {new Date().toLocaleDateString('en-IN', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
      
      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">Digital Product Delivery</h2>
        <p className="mb-4">
          Storevix is a Software-as-a-Service (SaaS) platform. As a digital product, there is no physical shipping involved.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">Service Access</h2>
        <ul className="list-disc pl-6 space-y-2">
          <li><strong>Immediate Access:</strong> Upon successful subscription payment, you will receive immediate access to the Storevix dashboard</li>
          <li><strong>Account Credentials:</strong> Login credentials will be sent to your registered email address</li>
          <li><strong>Cloud-Based:</strong> The service is accessible from any device with an internet connection</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">Service Availability</h2>
        <ul className="list-disc pl-6 space-y-2">
          <li>Storevix aims for 99.9% uptime availability</li>
          <li>Scheduled maintenance will be communicated in advance via email</li>
          <li>Emergency maintenance may occur without prior notice</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">Data Synchronization</h2>
        <ul className="list-disc pl-6 space-y-2">
          <li>Shopify orders are synchronized automatically every 5 minutes</li>
          <li>Manual sync is available at any time from the dashboard</li>
          <li>Large order histories may take up to 15 minutes for initial sync</li>
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-semibold mb-4">Support</h2>
        <p>
          For any access issues or technical support, please contact us at <a href="mailto:support@storevix.com" className="text-primary hover:underline">support@storevix.com</a>
        </p>
      </section>
    </PolicyLayout>
  );
}

export function PrivacyPolicy() {
  return (
    <PolicyLayout title="Privacy Policy">
      <p className="text-muted-foreground text-lg mb-6">Last updated: {new Date().toLocaleDateString('en-IN', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
      
      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">1. Information We Collect</h2>
        <p className="mb-4">We collect information you provide directly:</p>
        <ul className="list-disc pl-6 space-y-2 mb-4">
          <li><strong>Account Information:</strong> Name, email address, password</li>
          <li><strong>Store Data:</strong> Shopify store URL and access tokens</li>
          <li><strong>Order Data:</strong> Order details, customer information, product data synced from Shopify</li>
          <li><strong>Payment Information:</strong> Processed securely through Razorpay</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">2. How We Use Your Information</h2>
        <ul className="list-disc pl-6 space-y-2">
          <li>To provide and maintain the Storevix service</li>
          <li>To calculate profit and loss metrics</li>
          <li>To send service-related communications</li>
          <li>To improve our service and user experience</li>
          <li>To comply with legal obligations</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">3. Data Security</h2>
        <ul className="list-disc pl-6 space-y-2">
          <li>All data is encrypted in transit using SSL/TLS</li>
          <li>Passwords are hashed using industry-standard algorithms</li>
          <li>Access to data is restricted to authorized personnel only</li>
          <li>Regular security audits are conducted</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">4. Data Sharing</h2>
        <p className="mb-4">We do not sell your personal information. We may share data with:</p>
        <ul className="list-disc pl-6 space-y-2">
          <li><strong>Service Providers:</strong> Razorpay for payment processing, cloud hosting providers</li>
          <li><strong>Legal Requirements:</strong> When required by law or to protect our rights</li>
          <li><strong>Business Transfers:</strong> In case of merger or acquisition</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">5. Your Rights</h2>
        <p className="mb-4">You have the right to:</p>
        <ul className="list-disc pl-6 space-y-2">
          <li>Access your personal data</li>
          <li>Correct inaccurate data</li>
          <li>Request deletion of your data</li>
          <li>Export your data</li>
          <li>Opt-out of marketing communications</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">6. Cookies</h2>
        <p>
          We use essential cookies to maintain your session and preferences. No third-party tracking cookies are used without your consent.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">7. Data Retention</h2>
        <p>
          We retain your data for as long as your account is active. Upon account deletion, data is removed within 30 days, except where required by law.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-semibold mb-4">8. Contact Us</h2>
        <p>
          For privacy-related inquiries, contact our Data Protection Officer at <a href="mailto:privacy@storevix.com" className="text-primary hover:underline">privacy@storevix.com</a>
        </p>
      </section>
    </PolicyLayout>
  );
}

export function ContactUs() {
  return (
    <PolicyLayout title="Contact Us">
      <p className="text-muted-foreground text-lg mb-8">
        We're here to help! Reach out to us through any of the following channels.
      </p>
      
      <div className="grid md:grid-cols-2 gap-6 mb-12">
        <div className="p-6 rounded-xl border border-border bg-card">
          <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
            <Mail className="h-6 w-6 text-primary" />
          </div>
          <h3 className="font-semibold text-lg mb-2">Email Support</h3>
          <p className="text-muted-foreground mb-3">For general inquiries and support</p>
          <a href="mailto:support@storevix.com" className="text-primary hover:underline font-medium" data-testid="email-support">
            support@storevix.com
          </a>
        </div>

        <div className="p-6 rounded-xl border border-border bg-card">
          <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
            <Phone className="h-6 w-6 text-primary" />
          </div>
          <h3 className="font-semibold text-lg mb-2">Phone Support</h3>
          <p className="text-muted-foreground mb-3">Monday to Friday, 10 AM - 6 PM IST</p>
          <a href="tel:+919876543210" className="text-primary hover:underline font-medium" data-testid="phone-support">
            +91 98765 43210
          </a>
        </div>
      </div>

      <section className="mb-8">
        <div className="p-6 rounded-xl border border-border bg-card">
          <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
            <MapPin className="h-6 w-6 text-primary" />
          </div>
          <h3 className="font-semibold text-lg mb-2">Business Address</h3>
          <address className="text-muted-foreground not-italic" data-testid="business-address">
            Storevix Technologies Pvt. Ltd.<br />
            123 Tech Park, Sector 5<br />
            Mumbai, Maharashtra 400001<br />
            India
          </address>
        </div>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-4">Response Times</h2>
        <ul className="list-disc pl-6 space-y-2">
          <li><strong>Email:</strong> Within 24 hours on business days</li>
          <li><strong>Phone:</strong> Immediate during business hours</li>
          <li><strong>Critical Issues:</strong> Priority support for Pro plan subscribers</li>
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-semibold mb-4">Specific Inquiries</h2>
        <ul className="space-y-3">
          <li>
            <strong>Sales & Pricing:</strong>{" "}
            <a href="mailto:sales@storevix.com" className="text-primary hover:underline">sales@storevix.com</a>
          </li>
          <li>
            <strong>Technical Support:</strong>{" "}
            <a href="mailto:support@storevix.com" className="text-primary hover:underline">support@storevix.com</a>
          </li>
          <li>
            <strong>Partnerships:</strong>{" "}
            <a href="mailto:partners@storevix.com" className="text-primary hover:underline">partners@storevix.com</a>
          </li>
          <li>
            <strong>Legal & Compliance:</strong>{" "}
            <a href="mailto:legal@storevix.com" className="text-primary hover:underline">legal@storevix.com</a>
          </li>
        </ul>
      </section>
    </PolicyLayout>
  );
}

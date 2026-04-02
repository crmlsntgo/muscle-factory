import { Link } from 'react-router-dom';
import MarketingNavbar from '../components/Layout/MarketingNavbar';

export default function LegalTermsPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      <MarketingNavbar />

      <div className="min-h-screen px-4 pt-40 pb-10">
        <div className="mx-auto w-full max-w-4xl bg-white rounded-2xl p-8 shadow-xl border border-red-100 space-y-8">
          <div>
            <h1 className="text-3xl font-bold">Terms of Use and Privacy Policy</h1>
            <p className="text-sm text-slate-600 mt-2">
              Effective date: April 2, 2026
            </p>
            <p className="text-sm text-slate-600 mt-1">
              Please read these terms carefully before creating an account and using Muscle Factory services.
            </p>
          </div>

          <section className="space-y-3">
            <h2 className="text-xl font-semibold text-red-700">Terms of Use</h2>
            <p className="text-sm text-slate-700">
              By creating an account and using this application, you agree to these Terms of Use. If you do not agree,
              do not use the service.
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700">
              <li>You must provide accurate information when registering and managing your account.</li>
              <li>You are responsible for protecting your account credentials and for all activity under your account.</li>
              <li>You agree not to misuse the platform, including unauthorized access, data scraping, or harmful behavior.</li>
              <li>Nutrition and fitness calculations are provided for general informational purposes and are not medical advice.</li>
              <li>We may update, suspend, or discontinue features to improve security, reliability, or legal compliance.</li>
              <li>Violation of these terms may result in account suspension or termination.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-semibold text-red-700">Privacy Policy</h2>
            <p className="text-sm text-slate-700">
              This section explains how we collect, use, and protect personal data when you use the application.
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700">
              <li>We collect account and profile details such as name, email, and fitness-related inputs you provide.</li>
              <li>We use your data to operate the app, store records, generate calculations, and provide notifications.</li>
              <li>We may retain data as required for service operation, security, and legal obligations.</li>
              <li>Only authorized users and administrators can access data according to role-based security rules.</li>
              <li>We implement reasonable safeguards to protect your data but cannot guarantee absolute security.</li>
              <li>You may request account updates or data changes through available account settings and admin support.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-semibold text-red-700">Contact and Updates</h2>
            <p className="text-sm text-slate-700">
              We may revise these terms from time to time. Continued use of the platform after changes means you accept
              the updated terms.
            </p>
            <p className="text-sm text-slate-700">
              For questions about these terms or privacy practices, please contact gym administration.
            </p>
          </section>

          <div className="pt-2">
            <Link
              to="/register"
              className="inline-flex items-center px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-semibold transition-colors"
            >
              Back to Register
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

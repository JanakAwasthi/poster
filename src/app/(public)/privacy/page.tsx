import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "What Poster collects, why it is collected, and the choices you have.",
};

export default function PrivacyPage() {
  return (
    <main className="shell py-10 max-[768px]:py-6">
      <div className="mx-auto w-full max-w-2xl">
        <p className="eyebrow">Privacy · गोपनीयता</p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl">
          Privacy Policy
        </h1>
        <p className="mt-2 text-sm text-stone">Effective September 2026</p>

        <div className="mt-8 space-y-7 text-[0.95rem] leading-relaxed text-ink-soft">
          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              Who we are
            </h2>
            <p className="mt-2">
              Poster is a public noticeboard for Nepal — rooms, jobs, lost
              things, events and local news, posted by the people and offices
              around you. This policy explains what we handle when you use
              Poster.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              What we collect
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                <span className="text-ink">Account details</span> — your email
                address, name, username, profile photo, city and bio. When you
                sign in with Google, we receive the basic profile information
                Google shares with us (name, email and avatar).
              </li>
              <li>
                <span className="text-ink">What you post</span> — notices,
                photos, comments, messages and the categories and places you
                tag them with.
              </li>
              <li>
                <span className="text-ink">How you use Poster</span> — likes,
                saves, follows and which notices you open, so the wall can show
                you what matters first.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              How we use it
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>To run the wall: publishing notices, comments and messages.</li>
              <li>
                To personalise your feed and show notices from your city and
                the people you follow.
              </li>
              <li>
                To keep Poster safe — moderating spam, abuse and content that
                breaks the rules.
              </li>
              <li>
                To send you the emails the product depends on, such as password
                resets.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              Where it is stored
            </h2>
            <p className="mt-2">
              Poster runs on Supabase (database, authentication and file
              storage) and Vercel (hosting), with transactional email sent
              through Resend. These providers process data only to run Poster
              on our behalf. We do not sell your personal information, we do
              not run advertising, and we do not share your data with anyone
              else except where the law requires it.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              Cookies
            </h2>
            <p className="mt-2">
              Poster uses only the session cookie needed to keep you signed
              in. There are no advertising or third-party tracking cookies.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              Your choices
            </h2>
            <p className="mt-2">
              You can edit your profile and posts at any time from Settings. To
              request a copy or deletion of your account and everything
              attached to it, contact us using the address below and we will
              act on it promptly.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              Contact
            </h2>
            <p className="mt-2">
              Questions about this policy? Email{" "}
              <a
                href="mailto:janakawasthi96@gmail.com"
                className="text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:text-crimson"
              >
                janakawasthi96@gmail.com
              </a>
              .
            </p>
          </section>
        </div>

        <p className="mt-10 text-sm text-stone">
          See also our{" "}
          <a
            href="/terms"
            className="text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:text-crimson"
          >
            Terms of Service
          </a>
          .
        </p>
      </div>
    </main>
  );
}

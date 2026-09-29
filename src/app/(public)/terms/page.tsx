import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The rules for using Poster — your account, your posts and ours.",
};

export default function TermsPage() {
  return (
    <main className="shell py-10 max-[768px]:py-6">
      <div className="mx-auto w-full max-w-2xl">
        <p className="eyebrow">Terms · शर्तहरू</p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl">
          Terms of Service
        </h1>
        <p className="mt-2 text-sm text-stone">Effective September 2026</p>

        <div className="mt-8 space-y-7 text-[0.95rem] leading-relaxed text-ink-soft">
          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              Using Poster
            </h2>
            <p className="mt-2">
              Poster is a public noticeboard for Nepal. By creating an account
              or browsing the wall you agree to these terms. If you do not
              agree, please do not use Poster.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              Your account
            </h2>
            <p className="mt-2">
              You are responsible for your account and for anything posted
              under it. Give us accurate information when you sign up, keep
              your password to yourself, and tell us right away if you think
              your account has been used by someone else. You must be old
              enough to consent to these terms in your country.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              Your posts stay yours
            </h2>
            <p className="mt-2">
              You own the notices, photos and messages you post. So that
              Poster can display them to others, you give us a non-exclusive,
              royalty-free licence to host, copy and show that content as part
              of running the service. Remove the content and this licence ends
              for the public wall, though copies may linger briefly in
              backups.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              Play fair on the board
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                No unlawful content, fraud, harassment, hate or content that
                exploits or endangers others.
              </li>
              <li>
                No spam, duplicate posting, impersonation or automated
                scraping of the wall.
              </li>
              <li>
                Post only what you have the right to post — respect other
                people&apos;s privacy, photographs and trademarks.
              </li>
              <li>
                Do not try to break into, overload or reverse-engineer
                Poster.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              Moderation
            </h2>
            <p className="mt-2">
              We may remove content or restrict accounts that break these
              rules or put the wall at risk. Where we can, we will tell you
              why. Serious or repeated breaches may end the account.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              The service as-is
            </h2>
            <p className="mt-2">
              Poster is provided &ldquo;as is&rdquo;. Notices are written by
              the people and offices who posted them — we do not guarantee
              they are accurate, and you rely on them at your own risk. To the
              fullest extent the law allows, we are not liable for losses
              arising from your use of Poster or the notices on it.
            </p>
          </section>

          <section>
            <h2 className="font-display text-lg font-semibold text-ink">
              Changes and contact
            </h2>
            <p className="mt-2">
              We may update these terms as Poster grows; the effective date at
              the top shows when the current version took effect. Questions?
              Email{" "}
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
            href="/privacy"
            className="text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:text-crimson"
          >
            Privacy Policy
          </a>
          .
        </p>
      </div>
    </main>
  );
}

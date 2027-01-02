import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  EyeOff,
  MapPin,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";

import { getViewer } from "@/lib/auth";
import { NoticeWall } from "@/components/notice-wall";

const CATEGORIES = [
  ["समाचार", "News"],
  ["रोजगारी", "Jobs"],
  ["कोठा र फ्ल्याट", "Rooms & flats"],
  ["सम्पत्ति", "Property"],
  ["शिक्षा", "Education"],
  ["ट्युसन", "Tuition"],
  ["कार्यक्रम", "Events"],
  ["व्यापार", "Business"],
  ["सेवा", "Services"],
  ["किन्ने बेच्ने", "Buy & sell"],
  ["हराएको भेट्यो", "Lost & found"],
  ["समुदाय", "Community"],
  ["घोषणा", "Announcements"],
  ["आपतकाल", "Emergency"],
  ["छुट", "Offers"],
  ["सवारी", "Vehicles"],
  ["खाना", "Food"],
  ["खेलकुद", "Sports"],
  ["प्रविधि", "Technology"],
  ["यात्रा", "Travel"],
  ["अवसर", "Opportunities"],
  ["सरकारी सूचना", "Local notices"],
  ["संगठन", "Organisations"],
  ["अन्य", "Other"],
];

const STEPS = [
  {
    n: "01",
    title: "Pick your spot",
    body: "Choose an area, or let Poster use your location once. Neighbours only ever see the part of town you posted to — never where you were standing.",
  },
  {
    n: "02",
    title: "Write the notice",
    body: "A title, a few lines, a photo if you have one. Twenty-four categories, so people can follow just the parts of the board they care about.",
  },
  {
    n: "03",
    title: "It goes up",
    body: "Everyone in that area sees it in their feed. Local offices can pin urgent notices — water cuts, road closures, elections — to the top.",
  },
];

const PRIVACY = [
  {
    icon: EyeOff,
    title: "Area, never a pin",
    body: "The exact spot lives in a table you and staff only can read. What neighbours get is the area, blurred to about 300 metres.",
  },
  {
    icon: ShieldCheck,
    title: "A person reads reports",
    body: "Reports are scored to surface the bad ones first, then reviewed by a human. Nothing is taken down automatically.",
  },
  {
    icon: MessageSquare,
    title: "Your number stays hidden",
    body: "There are no phone numbers on Poster. You decide who may message you, and conversations are one to one.",
  },
];

function FeaturedNotice() {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <article className="notice overflow-hidden">
        {/* The board strip: amber signal type on the slab itself. */}
        <div className="flex items-center justify-between gap-3 bg-board px-4 py-2.5">
          <span className="mono text-[0.7rem] font-bold uppercase tracking-[0.2em] text-board-ink">
            Live · <span lang="ne">बनेश्वर</span>
          </span>
          <span className="mono text-[0.7rem] font-semibold uppercase tracking-[0.15em] text-board-ink/55">
            KTM · 2m
          </span>
        </div>

        <div className="px-5 pb-5 pt-4">
          <div className="flex items-center gap-2">
            <span className="stamp">जरुरी</span>
            <span className="text-xs font-semibold uppercase tracking-[0.1em] text-stone">
              <span lang="ne">सरकारी सूचना</span>
              <span aria-hidden="true"> · </span>
              <span className="normal-case tracking-normal">Local notice</span>
            </span>
          </div>

          <h3 className="mt-3 font-display text-3xl leading-[1.1]">
            पानी आपूर्ति बन्द
          </h3>
          <p className="mt-1 text-sm font-medium text-ink-soft">
            Water supply paused, Baneshwar
          </p>

          <p className="mt-4 text-[0.95rem] leading-relaxed text-ink-soft">
            सन्ध्या ६ बजेदेखि १० बजेसम्म। Main line repair at Dharmana —
            tanker service on request.
          </p>

          <footer className="mt-5 flex items-baseline justify-between gap-3 border-t border-line pt-4">
            <span className="truncate text-[0.8rem] font-semibold">
              Kathmandu Upatyaka Khanepani
            </span>
            <span className="mono shrink-0 text-stone">2m ago</span>
          </footer>
        </div>
      </article>

      <div className="mono mt-5 flex items-center justify-center gap-2 text-stone">
        <MapPin className="h-4 w-4" aria-hidden="true" />
        <span lang="ne">बनेश्वर</span>
        <span aria-hidden="true">·</span>
        <span>340 m from you</span>
      </div>
    </div>
  );
}

/**
 * The signed-out landing page. Signed-in visitors belong on their wall —
 * `/` flips to the feed the moment there is a session, which is also what
 * makes the homepage read as two different pages before and after login.
 */
export default async function HomePage() {
  const viewer = await getViewer();
  if (viewer.userId) redirect("/home");

  return (
    <>
      <main>
        {/* ---------------------------------------------------------------- */}
        {/* Hero                                                             */}
        {/* ---------------------------------------------------------------- */}
        <section className="relative overflow-hidden">
          {/* The awning unfurls right under the header — shop open. */}
          <div className="awning absolute inset-x-0 top-0" aria-hidden="true" />
          <div
            className="wall-grain pointer-events-none absolute inset-0"
            aria-hidden="true"
          />

          <div className="relative shell grid items-center gap-12 py-16 sm:py-24 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:py-28">
            <div>
              <p className="eyebrow rise-in">नेपालभर · Every corner of Nepal</p>

              <h1
                className="rise-in mt-5 text-[clamp(3rem,8.5vw,6rem)] leading-[0.95]"
                style={{ animationDelay: "80ms" }}
              >
                The noticeboard
                <br />
                for{" "}
                <span className="inline-block bg-amber px-2.5 py-1 leading-[1.15] text-on-accent">
                  Nepal
                </span>
              </h1>

              <p
                className="rise-in mt-6 inline-block bg-board px-3 py-1.5 font-display text-xl font-bold uppercase tracking-[0.12em] text-board-ink sm:text-2xl"
                style={{ animationDelay: "160ms" }}
              >
                Rooms · jobs · road closures · lost &amp; found
              </p>

              <p
                className="rise-in mt-5 max-w-xl text-base leading-relaxed text-ink-soft sm:text-lg"
                style={{ animationDelay: "220ms" }}
              >
                Water cuts, road diversions, lost keys, a room going spare,
                Saturday&apos;s clean-up drive — posted by the people and offices
                actually there. Not a feed from the other side of the country.
              </p>

              <div
                className="rise-in mt-8 flex flex-col gap-3 sm:flex-row sm:items-center"
                style={{ animationDelay: "300ms" }}
              >
                <Link href="/signup" className="btn btn-primary">
                  Post a notice
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <a href="#wall" className="btn btn-ghost">
                  See the board
                </a>
              </div>

              <p
                className="rise-in mono mt-7 flex flex-wrap items-center gap-x-2 gap-y-1 text-stone"
                style={{ animationDelay: "360ms" }}
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Email or Google sign-in</span>
                <span aria-hidden="true">·</span>
                <span>Your exact location is never public</span>
              </p>
            </div>

            <div className="rise-in" style={{ animationDelay: "240ms" }}>
              <FeaturedNotice />
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* The board                                                        */}
        {/* ---------------------------------------------------------------- */}
        <NoticeWall />

        {/* ---------------------------------------------------------------- */}
        {/* Categories                                                       */}
        {/* ---------------------------------------------------------------- */}
        <section id="categories" data-reveal className="scroll-mt-20">
          <div className="shell py-16 sm:py-24">
            <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
              <div>
                <p className="eyebrow">Categories · वर्गहरू</p>
                <h2 className="mt-3 text-3xl sm:text-4xl">
                  Twenty-four
                  <br />
                  ways to post.
                </h2>
                <p className="mt-4 text-base leading-relaxed text-ink-soft">
                  Follow only what you need. A landlord does not have to read
                  the tuition listings, and nobody has to read everything.
                </p>
              </div>

              <ul className="flex flex-wrap gap-2.5 self-start sm:gap-3">
                {CATEGORIES.map(([ne, en]) => (
                  <li key={en}>
                    <span className="chip">
                      <span lang="ne" className="font-semibold text-ink">
                        {ne}
                      </span>
                      <span aria-hidden="true" className="text-line-strong">
                        /
                      </span>
                      <span>{en}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* How it works                                                     */}
        {/* ---------------------------------------------------------------- */}
        <section
          id="how"
          data-reveal
          className="scroll-mt-20 border-y border-line bg-wall"
        >
          <div className="shell py-16 sm:py-24">
            <p className="eyebrow">How it works · कसरी काम गर्छ</p>
            <h2 className="mt-3 max-w-2xl text-3xl sm:text-5xl">
              Post it where it matters.
            </h2>

            <ol className="mt-10 grid gap-7 sm:grid-cols-3 sm:gap-9">
              {STEPS.map((step) => (
                <li key={step.n} className="border-t-2 border-ink pt-4">
                  <span className="mono text-crimson">{step.n}</span>
                  <h3 className="mt-3 text-2xl">{step.title}</h3>
                  <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-soft">
                    {step.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Privacy rules — plain page background, same as the rest           */}
        {/* ---------------------------------------------------------------- */}
        <section id="privacy" data-reveal className="scroll-mt-20">
          <div className="shell py-16 sm:py-24">
            <div className="max-w-2xl">
              <p className="eyebrow">Location &amp; privacy · ठेगाना</p>
              <h2 className="mt-3 text-3xl sm:text-5xl">
                Your street,
                <br />
                not your address.
              </h2>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-soft sm:text-lg">
                A noticeboard only works if people are willing to post on it.
                Three rules we do not bend.
              </p>
            </div>

            <div className="mt-12 grid gap-8 sm:grid-cols-3 sm:gap-10">
              {PRIVACY.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="border-t-2 border-ink pt-5">
                    <Icon className="h-6 w-6 text-ink" aria-hidden="true" />
                    <h3 className="mt-4 text-xl">{item.title}</h3>
                    <p className="mt-2.5 text-[0.95rem] leading-relaxed text-ink-soft">
                      {item.body}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Closing call — board-black terminal band                         */}
        {/* ---------------------------------------------------------------- */}
        <div className="awning" aria-hidden="true" />
        <section data-reveal className="bg-board text-board-ink">
          <div className="shell flex flex-col items-start gap-8 py-14 sm:py-16 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-3xl sm:text-4xl">
                Something happening on your street?
              </h2>
              <p className="mt-3 max-w-xl text-base leading-relaxed text-board-ink/70">
                Write it up once and everyone around you will see it. It takes
                about a minute.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link
                href="/signup"
                className="btn btn-signal"
              >
                Post a notice
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/login"
                className="btn !border-board-ink/50 !bg-transparent !text-board-ink hover:!bg-board-ink/10"
              >
                Log in
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}

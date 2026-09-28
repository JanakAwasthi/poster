type Notice = {
  id: string;
  status: string;
  categoryNe: string;
  categoryEn: string;
  categoryColor: string;
  title: string;
  body: string;
  source: string;
  place: string;
  time: string;
  tilt: string;
  offset: string;
  delay: number;
};

/**
 * Sample notices shown on the landing page. They stand in for the real feed,
 * which needs a database, so the wall is static data with no fetch.
 */
const NOTICES: Notice[] = [
  {
    id: "n1",
    status: "नयाँ",
    categoryNe: "सरकारी सूचना",
    categoryEn: "Local notice",
    categoryColor: "#334155",
    title: "Water supply paused in Baneshwar",
    body: "पानी आपूर्ति सन्ध्या ६ बजेदेखि १० बजेसम्म बन्द। Repair work on the main line at Dharmana.",
    source: "Kathmandu Upatyaka Khanepani",
    place: "Baneshwar, KMC",
    time: "2h",
    tilt: "-1.1deg",
    offset: "lg:mt-0",
    delay: 80,
  },
  {
    id: "n2",
    status: "जरुरी",
    categoryNe: "सवारी साधन",
    categoryEn: "Vehicles",
    categoryColor: "#0284c7",
    title: "Ring Road diversion at Koteshwor",
    body: "Eastbound traffic moves via Tinkune until Friday. City buses are rerouted through Gaushala.",
    source: "Metropolitan Traffic Police",
    place: "Koteshwor",
    time: "40m",
    tilt: "0.9deg",
    offset: "lg:mt-10",
    delay: 160,
  },
  {
    id: "n3",
    status: "भेट्यो",
    categoryNe: "हराएको भेट्यो",
    categoryEn: "Lost & found",
    categoryColor: "#dc2626",
    title: "House keys found near Ratnapark",
    body: "Three keys on a blue plastic ring, handed to the tea stall beside the bus stop.",
    source: "Sita S.",
    place: "Ratnapark",
    time: "5h",
    tilt: "-0.6deg",
    offset: "lg:mt-4",
    delay: 240,
  },
  {
    id: "n4",
    status: "नयाँ",
    categoryNe: "कोठा र फ्ल्याट",
    categoryEn: "Rooms & flats",
    categoryColor: "#0891b2",
    title: "2BHK to rent in Baluwatar",
    body: "रु १८,००० per month, north facing, one year minimum. No brokerage.",
    source: "Aayush G.",
    place: "Baluwatar",
    time: "1d",
    tilt: "1.2deg",
    offset: "lg:mt-0",
    delay: 320,
  },
  {
    id: "n5",
    status: "आज",
    categoryNe: "रोजगारी",
    categoryEn: "Jobs",
    categoryColor: "#2563eb",
    title: "Counter staff wanted, New Road",
    body: "Full time, रु २४,००० a month. Nepali and English; experience preferred but not required.",
    source: "Sharma Traders",
    place: "New Road",
    time: "6h",
    tilt: "-0.9deg",
    offset: "lg:mt-12",
    delay: 400,
  },
  {
    id: "n6",
    status: "शनि",
    categoryNe: "कार्यक्रम",
    categoryEn: "Events",
    categoryColor: "#db2777",
    title: "Neighbourhood clean-up drive",
    body: "Saturday, 7:00am at the local office. Bags and gloves provided — bring nothing.",
    source: "Lalitpur Municipal Office",
    place: "Lalitpur",
    time: "3h",
    tilt: "0.7deg",
    offset: "lg:mt-6",
    delay: 480,
  },
];

function NoticeCard({ notice }: { notice: Notice }) {
  return (
    <article className="notice tape h-full pt-7">
      {/* Outside the animated wrapper on purpose: the wrapper's transform
          would otherwise become the containing block for this stamp. */}
      <span className="stamp absolute -top-3 right-3">{notice.status}</span>

        <div
          className="paste-in flex h-full flex-col px-6 pb-6"
          style={{ animationDelay: `${notice.delay}ms` }}
        >
        <div className="flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: notice.categoryColor }}
            aria-hidden="true"
          />
          <span className="truncate text-xs font-semibold uppercase tracking-[0.1em] text-stone">
            <span lang="ne">{notice.categoryNe}</span>
            <span aria-hidden="true"> · </span>
            <span className="normal-case tracking-normal">
              {notice.categoryEn}
            </span>
          </span>
        </div>

        <h3 className="mt-3 font-display text-[1.4rem] leading-[1.15] text-ink">
          {notice.title}
        </h3>

        <p className="mt-2.5 text-[0.95rem] leading-relaxed text-ink-soft">
          {notice.body}
        </p>

        <footer className="mt-auto flex items-baseline justify-between gap-3 border-t border-line pt-3.5">
          <span className="truncate text-[0.8rem] font-semibold text-ink">
            {notice.source}
          </span>
          <span className="mono shrink-0 text-stone">
            {notice.place} · {notice.time}
          </span>
        </footer>
      </div>
    </article>
  );
}

export function NoticeWall() {
  return (
    <section
      id="wall"
      className="relative scroll-mt-20 overflow-hidden border-y border-line bg-wall"
    >
      <div className="wall-grain pointer-events-none absolute inset-0" aria-hidden="true" />

      <div className="shell relative py-16 sm:py-24">
        <div className="max-w-2xl">
          <p className="eyebrow">On the board · भित्रको बोर्ड</p>
          <h2 className="mt-3 text-3xl sm:text-5xl">
            Six notices, four streets,
            <br />
            one afternoon.
          </h2>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-soft sm:text-lg">
            This is what your feed looks like when it only contains the things
            happening within walking distance.
          </p>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
          {NOTICES.map((notice) => (
            <div key={notice.id}>
              <NoticeCard notice={notice} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

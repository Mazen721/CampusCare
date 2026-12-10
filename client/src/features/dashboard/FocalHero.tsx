import { ArrowRight, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

export interface FocalStat {
  label: string;
  value: string;
  tone?: 'gold' | 'rose' | 'emerald' | 'sky';
}

const STAT_TONES: Record<NonNullable<FocalStat['tone']>, string> = {
  gold: 'text-mnu-gold',
  rose: 'text-rose-300',
  emerald: 'text-emerald-300',
  sky: 'text-sky-300',
};

/** One big focal moment per role dashboard, driven only by real payload numbers. */
export function FocalHero({
  eyebrow,
  title,
  description,
  icon: Icon,
  stats,
  ctaLabel,
  ctaTo,
  urgent = false,
}: {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
  stats: FocalStat[];
  ctaLabel: string;
  ctaTo: string;
  urgent?: boolean;
}) {
  return (
    <section className="bg-hero-navy relative overflow-hidden rounded-3xl p-6 text-white shadow-hero sm:p-7">
      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold">
            {urgent ? (
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75 motion-reduce:animate-none" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-400" />
              </span>
            ) : (
              <span className="h-1.5 w-1.5 rounded-full bg-mnu-gold" aria-hidden="true" />
            )}
            {eyebrow}
          </span>
          <h2 className="mt-3 text-2xl font-black leading-snug sm:text-3xl">{title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-white/70">{description}</p>
          <Link
            to={ctaTo}
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-mnu-gold px-5 py-2.5 text-sm font-black text-mnu-navy shadow-float transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98]"
          >
            {ctaLabel}
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </div>
        <dl className="grid shrink-0 grid-cols-3 gap-3 lg:w-[380px]">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-white/15 bg-white/[0.08] p-2.5 text-center sm:p-3.5">
              <dd className={cn('text-xl font-black tabular-nums sm:text-3xl', STAT_TONES[stat.tone ?? 'gold'])}>{stat.value}</dd>
              <dt className="mt-1 text-[10px] font-bold leading-snug text-white/65 sm:text-[11px]">{stat.label}</dt>
            </div>
          ))}
        </dl>
      </div>
      <Icon className="pointer-events-none absolute -bottom-10 end-6 h-40 w-40 text-white/[0.06]" strokeWidth={1.1} aria-hidden="true" />
    </section>
  );
}

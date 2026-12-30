import { litres } from '../lib/format.js';

/** Bottle photo for a pack size. Used wherever a supplier has not uploaded their own picture. */
export const BottlePhoto = ({ size, className = '' }) => <img src={`/art/bottle-${size.toLowerCase()}.webp`} alt="" className={`h-full w-full object-cover ${className}`} loading="lazy" />;

/** The tanker with water moving in the tank. People who ask their device for less motion get a still picture. */
export const TankerMotion = ({ className = '', eager }) => (
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcSet="/art/tanker.webp" />
    <img src="/art/tanker-motion.webp" alt="" width="508" height="335" className={className} loading={eager ? 'eager' : 'lazy'} />
  </picture>
);

/** One tanker size. The gauge under the truck fills with the capacity, so sizes can be compared at a glance. */
export const TankerSize = ({ capacity }) => (
  <>
    <span className="block overflow-hidden rounded-lg"><TankerMotion eager className="aspect-[508/335] h-auto w-full object-cover" /></span>
    <span className="level mt-1.5 block h-2 rounded-full" aria-hidden="true"><i style={{ inset: '0 auto 0 0', width: `${12 + Math.sqrt(capacity / 20000) * 88}%` }} /></span>
    <span className="mt-1 block">{litres(capacity)}</span>
  </>
);

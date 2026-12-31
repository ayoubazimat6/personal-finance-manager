import {
  Award, Baby, Banknote, Bike, Book, Briefcase, Bus, CalendarHeart, Car, CarTaxiFront, Church, CircleEllipsis, CirclePlus, Coffee, CreditCard, Droplets, Dumbbell, FileText, Fuel, Gamepad2, Gem, Gift, GraduationCap,
  HandCoins, HandHeart, Heart, HeartPulse, House, KeyRound, Landmark, Laptop, Music, PartyPopper, PawPrint, Percent, Phone, PiggyBank, Plane, Receipt, Repeat, Scale, Scissors, Shield, ShieldCheck, Shirt, ShoppingBag,
  ShoppingBasket, ShoppingCart, Siren, Smartphone, Sofa, Sparkles, Store, Tag, Target, Ticket, TrainFront, TreePalm, Umbrella, Undo2, User, Users, Utensils, Wallet, Wifi, Wrench, Zap, type LucideIcon,
} from 'lucide-react';

/** Icônes proposées pour les catégories et les objectifs. Le nom est stocké en base. */
export const ICONS: Record<string, LucideIcon> = {
  tag: Tag, house: House, 'key-round': KeyRound, zap: Zap, droplets: Droplets, wifi: Wifi, wrench: Wrench, sofa: Sofa, 'shopping-basket': ShoppingBasket, 'shopping-cart': ShoppingCart, 'shopping-bag': ShoppingBag,
  utensils: Utensils, coffee: Coffee, bike: Bike, car: Car, fuel: Fuel, 'car-taxi-front': CarTaxiFront, bus: Bus, 'train-front': TrainFront, shield: Shield, user: User, shirt: Shirt, sparkles: Sparkles, scissors: Scissors,
  'heart-pulse': HeartPulse, dumbbell: Dumbbell, 'graduation-cap': GraduationCap, book: Book, users: Users, 'hand-heart': HandHeart, heart: Heart, baby: Baby, gift: Gift, siren: Siren, 'party-popper': PartyPopper, ticket: Ticket,
  plane: Plane, 'tree-palm': TreePalm, repeat: Repeat, 'gamepad-2': Gamepad2, music: Music, phone: Phone, smartphone: Smartphone, 'paw-print': PawPrint, church: Church, landmark: Landmark, receipt: Receipt, percent: Percent,
  'file-text': FileText, scale: Scale, 'circle-ellipsis': CircleEllipsis, briefcase: Briefcase, award: Award, laptop: Laptop, store: Store, 'undo-2': Undo2, 'circle-plus': CirclePlus, 'hand-coins': HandCoins, banknote: Banknote,
  'credit-card': CreditCard, wallet: Wallet, 'piggy-bank': PiggyBank, target: Target, 'shield-check': ShieldCheck, gem: Gem, 'calendar-heart': CalendarHeart, umbrella: Umbrella,
};

export function Icon({ name, className = 'size-5' }: { name: string; className?: string }) {
  const Component = ICONS[name] ?? Tag;
  return <Component className={className} aria-hidden />;
}

/** Pastille colorée : la couleur choisie pour la catégorie, l'icône pour la reconnaître sans la couleur. */
export function CategoryMark({ icon, color, small }: { icon: string; color: string; small?: boolean }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full ${small ? 'size-6' : 'size-10'}`} style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color: `color-mix(in srgb, ${color} 72%, var(--ink))` }}>
      <Icon name={icon} className={small ? 'size-3.5' : 'size-5'} />
    </span>
  );
}

export function IconPicker({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[0.95rem] font-medium">Icône</legend>
      <div className="grid max-h-44 grid-cols-7 gap-1 overflow-y-auto rounded-lg border border-line-strong p-1.5">
        {Object.keys(ICONS).map((name) => (
          <button key={name} type="button" aria-label={name.replaceAll('-', ' ')} aria-pressed={value === name} onClick={() => onChange(name)}
            className={`grid h-11 place-items-center rounded-lg ${value === name ? 'bg-accent text-on-accent' : 'text-muted hover:bg-sunken'}`}><Icon name={name} /></button>
        ))}
      </div>
    </fieldset>
  );
}

export const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[0.95rem] font-medium">Couleur</legend>
      <div className="flex flex-wrap items-center gap-2">
        {COLORS.map((c, i) => (
          <button key={c} type="button" aria-label={`Couleur ${i + 1}`} aria-pressed={value === c} onClick={() => onChange(c)} className="size-10 rounded-full border-4 border-bg aria-pressed:ring-2 aria-pressed:ring-ink" style={{ background: c }} />
        ))}
        <input type="color" aria-label="Autre couleur" value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-12 rounded-lg border border-line-strong bg-raised p-1" />
      </div>
    </fieldset>
  );
}

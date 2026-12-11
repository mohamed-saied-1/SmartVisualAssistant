import { Apple, Armchair, Backpack, Bed, Bike, Bird, Book, Box, Car, Cat, Clock, Coffee, Dog, Keyboard, Laptop, Mouse, Pizza, Scissors, Smartphone, Sofa, Sprout, Tv, Umbrella, User, Utensils, Wine } from "lucide-react";
import type { LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  person: User, laptop: Laptop, cup: Coffee, "cell phone": Smartphone, "potted plant": Sprout, plant: Sprout, book: Book,
  tv: Tv, keyboard: Keyboard, mouse: Mouse, chair: Armchair, couch: Sofa, bottle: Wine, "wine glass": Wine, car: Car, dog: Dog,
  cat: Cat, bicycle: Bike, "dining table": Utensils, bed: Bed, clock: Clock, scissors: Scissors, backpack: Backpack,
  umbrella: Umbrella, bird: Bird, apple: Apple, pizza: Pizza,
};

/** Vector fallback shown when no real frame crop is available for a detection. */
export function ClassIcon({ label, size = 26 }: { label: string; size?: number }) {
  const Icon = ICONS[label.toLowerCase()] ?? Box;
  return <Icon size={size} aria-hidden="true" />;
}

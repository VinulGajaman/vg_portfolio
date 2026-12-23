import Hero from "@/components/sections/Hero";
import { Journey } from "@/components/journey/Journey";

/**
 * Homepage: the hero, then one continuous 3D journey.
 * The previous flat sections are still in src/components/sections.
 */
export default function Home() {
  return (
    <>
      <Hero />
      <Journey />
    </>
  );
}

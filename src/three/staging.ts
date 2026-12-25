/**
 * The page is laid out for the scenes before they are built: how many screens each section has and how its copy
 * stands. So a place on the page is the same place before and after, and Back finds it at once.
 */
import { expertiseScene } from "./expertise-scene";
import { DRIVE, FILM, FLIGHT, lengthen, PAPER } from "./script";
import { workScene } from "./work-scene";

function names() {
  const expert = expertiseScene();
  return [...(expert === "board" ? [] : [expert]), "drive", "cinema", ...(workScene() === "film" ? ["film"] : [])];
}

export function dress() {
  const expert = expertiseScene();
  if (expert === "flight") lengthen(FLIGHT);
  if (expert === "paper") lengthen(PAPER);
  lengthen(DRIVE, "process");
  if (workScene() === "film") lengthen(FILM, "work");
  document.documentElement.classList.add(...names());
}

/** Without the 3D world the page is a plain document. */
export function undress() {
  document.documentElement.classList.remove(...names());
}

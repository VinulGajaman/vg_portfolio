/**
 * The page is laid out for the scenes before they are built: how many screens each section has and how its copy
 * stands. So a place on the page is the same place before and after, and Back finds it at once.
 */
import { contactScene } from "./contact-scene";
import { experienceScene } from "./experience-scene";
import { expertiseScene } from "./expertise-scene";
import { DRIVE, FILM, FLIGHT, lengthen, PAPER, SEASONS } from "./script";
import { workScene } from "./work-scene";

function names() {
  const expert = expertiseScene();
  return [...(expert === "board" ? [] : [expert]), "drive", "cinema", ...(workScene() === "film" ? ["film"] : []), ...(experienceScene() === "tree" ? ["seasons"] : []), ...(contactScene() === "studio" ? ["studio"] : [])];
}

export function dress() {
  const expert = expertiseScene();
  if (expert === "flight") lengthen(FLIGHT);
  if (expert === "paper") lengthen(PAPER);
  lengthen(DRIVE, "process");
  if (workScene() === "film") lengthen(FILM, "work");
  if (experienceScene() === "tree") lengthen(SEASONS, "experience");
  document.documentElement.classList.add(...names());
}

/** Without the 3D world the page is a plain document. */
export function undress() {
  document.documentElement.classList.remove(...names());
}

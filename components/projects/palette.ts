/** One colour per project, in the order of the list; every surface is tinted from it in the stylesheet. */
export const projectTints = ["#d99a1c", "#7c3aed", "#17924e"] as const;

/** The "new project" card that closes the list. */
export const contactTint = "#2f62e0";

export function tintFor(index: number) {
  return projectTints[((index % projectTints.length) + projectTints.length) % projectTints.length];
}

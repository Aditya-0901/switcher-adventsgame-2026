/** Shared series reward used by gameplay and balancing bots. */
export const HEART_MAX = 3;
export const HEART_FULL_BONUS = 20;
export const HEART_TARGETS = { farbenlager: 10, geschenkturm: 4, bescherung: 8 } as const;

/**
 * Bescherung: Serie zählt nur aufeinanderfolgend belieferte Häuser.
 * Ein leer durchgelaufenes Haus setzt auf 0, ein danebengeworfenes Geschenk nicht.
 */
export type DeliveryEvent = "delivered" | "houseMissed" | "throwMissed";
export const nextDeliveryStreak = (streak: number, event: DeliveryEvent) =>
  event === "delivered" ? streak + 1 : event === "houseMissed" ? 0 : streak;

export function seriesReward(streak: number, target: number, lives: number) {
  const earned = streak > 0 && streak % target === 0;
  return {
    earned,
    lives: earned ? Math.min(HEART_MAX, lives + 1) : lives,
    bonus: earned && lives >= HEART_MAX ? HEART_FULL_BONUS : 0,
    progress: streak % target,
  };
}

export const nextPerfectStreak = (streak: number, perfect: boolean) => perfect ? streak + 1 : 0;
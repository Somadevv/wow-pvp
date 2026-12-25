// Seconds a projectile is in the air, so its hit can be shown on arrival. Speeds match effects.js.
const SPEED = { Frostbolt: 45, 'Ice Lance': 85, 'Fire Blast': 140, 'Deadly Throw': 60 };
export const travel = (name, distance) => SPEED[name] ? Math.max(0.12, Math.min(0.5, distance / SPEED[name])) : 0;

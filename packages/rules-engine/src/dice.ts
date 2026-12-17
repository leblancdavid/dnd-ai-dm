/**
 * Dice and d20 resolution. Every function accepts an optional RNG so the
 * whole engine is deterministic in tests.
 */

export type Rng = () => number;

export const defaultRng: Rng = () => Math.random();

export type RollMode = "normal" | "advantage" | "disadvantage";

export interface Roll {
  count: number;
  sides: number;
  modifier: number;
  rolls: number[];
  total: number;
  expression: string;
}

export function fixedRoll(total: number): Roll {
  return { count: 0, sides: 0, modifier: total, rolls: [], total, expression: String(total) };
}

export function rollDie(sides: number, rng: Rng = defaultRng): number {
  if (!Number.isInteger(sides) || sides < 1) {
    throw new Error(`Invalid die size: ${sides}`);
  }
  return Math.floor(rng() * sides) + 1;
}

export function formatModifier(modifier: number): string {
  if (modifier === 0) return "";
  return modifier > 0 ? `+${modifier}` : `${modifier}`;
}

export function rollDice(
  count: number,
  sides: number,
  modifier = 0,
  rng: Rng = defaultRng,
): Roll {
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    throw new Error(`Invalid number of dice: ${count}`);
  }
  if (!Number.isInteger(sides) || sides < 1 || sides > 1000) {
    throw new Error(`Invalid die size: ${sides}`);
  }
  const rolls = Array.from({ length: count }, () => rollDie(sides, rng));
  const total = rolls.reduce((sum, value) => sum + value, 0) + modifier;
  return {
    count,
    sides,
    modifier,
    rolls,
    total,
    expression: `${count}d${sides}${formatModifier(modifier)}`,
  };
}

const DICE_RE = /^\s*(\d{1,2})\s*d\s*(\d{1,3})\s*([+-]\s*\d{1,3})?\s*$/i;

export interface DiceExpression {
  count: number;
  sides: number;
  modifier: number;
}

export function parseDice(expression: string): DiceExpression | null {
  const match = DICE_RE.exec(expression);
  if (!match) return null;
  return {
    count: Number(match[1]),
    sides: Number(match[2]),
    modifier: match[3] ? Number(match[3].replace(/\s+/g, "")) : 0,
  };
}

export function rollExpression(expression: string, rng: Rng = defaultRng): Roll {
  const parsed = parseDice(expression);
  if (!parsed) {
    throw new Error(`Invalid dice expression "${expression}". Use NdM+L, e.g. 2d6+3.`);
  }
  return rollDice(parsed.count, parsed.sides, parsed.modifier, rng);
}

export interface D20Result {
  natural: number;
  discarded: number | null;
  effectiveFace?: number;
  /** The unadjusted total when a feature replaces the result of a check. */
  rolledTotal?: number;
  modifier: number;
  total: number;
  mode: RollMode;
}

export function rollD20(
  modifier = 0,
  mode: RollMode = "normal",
  rng: Rng = defaultRng,
  minimumFace?: number,
  lucky = false,
): D20Result {
  let a = rollDie(20, rng);
  let b = mode === "normal" ? null : rollDie(20, rng);
  if (lucky && a === 1) a = rollDie(20, rng);
  else if (lucky && b === 1) b = rollDie(20, rng);
  const natural = b === null ? a : mode === "advantage" ? Math.max(a, b) : Math.min(a, b);
  const discarded = b === null ? null : mode === "advantage" ? Math.min(a, b) : Math.max(a, b);
  const effectiveFace = Math.max(natural, minimumFace ?? 1);
  return { natural, discarded, modifier, total: effectiveFace + modifier, mode,
    ...(effectiveFace !== natural && { effectiveFace }) };
}

export interface CheckResult extends D20Result {
  dc: number;
  success: boolean;
  criticalSuccess: boolean;
  criticalFailure: boolean;
}

export function applyCheckFloor(roll: D20Result, minimumTotal?: number): D20Result {
  return minimumTotal !== undefined && roll.total < minimumTotal
    ? { ...roll, rolledTotal: roll.total, total: minimumTotal } : roll;
}

export function abilityCheck(args: {
  modifier: number;
  dc: number;
  mode?: RollMode;
  rng?: Rng;
  minimumFace?: number;
  minimumTotal?: number;
  lucky?: boolean;
}): CheckResult {
  const { modifier, dc, mode = "normal", rng = defaultRng, minimumFace } = args;
  const roll = applyCheckFloor(rollD20(modifier, mode, rng, minimumFace, args.lucky), args.minimumTotal);
  const criticalSuccess = roll.natural === 20;
  const criticalFailure = roll.rolledTotal === undefined && (roll.effectiveFace ?? roll.natural) === 1;
  const success = criticalSuccess || (!criticalFailure && roll.total >= dc);
  return { ...roll, dc, success, criticalSuccess, criticalFailure };
}

export interface SavingThrowResult extends D20Result {
  dc: number;
  success: boolean;
}

/**
 * A d20 saving throw against a DC. Saves have no automatic critical success or
 * failure: only the total matters, unlike ability checks.
 */
export function savingThrow(args: {
  modifier: number;
  dc: number;
  mode?: RollMode;
  rng?: Rng;
  lucky?: boolean;
}): SavingThrowResult {
  const { modifier, dc, mode = "normal", rng = defaultRng } = args;
  const roll = rollD20(modifier, mode, rng, undefined, args.lucky);
  return { ...roll, dc, success: roll.total >= dc };
}

export interface AttackRollResult {
  attack: D20Result;
  targetAc: number;
  hit: boolean;
  critical: boolean;
  criticalMiss: boolean;
  damage: Roll | null;
}

export function rollAttack(args: {
  attackBonus: number;
  targetAc: number;
  /** Damage dice plus flat modifier, e.g. "1d8+3". */
  damage: string;
  mode?: RollMode;
  rng?: Rng;
  criticalOnHit?: boolean;
  lucky?: boolean;
}): AttackRollResult {
  const { attackBonus, targetAc, damage, mode = "normal", rng = defaultRng } = args;
  return resolveRolledAttack(rollD20(attackBonus, mode, rng, undefined, args.lucky), targetAc, damage, rng, args.criticalOnHit);
}

export function attackHits(attack: D20Result, targetAc: number, criticalThreshold = 20): boolean {
  return attack.natural >= criticalThreshold || (attack.natural !== 1 && attack.total >= targetAc);
}

export function resolveRolledAttack(
  attack: D20Result,
  targetAc: number,
  damage: string,
  rng: Rng = defaultRng,
  criticalOnHit = false,
  options?: { criticalThreshold?: number; rerollWeaponDice?: boolean; damageRoll?: Roll },
): AttackRollResult {
  const criticalMiss = attack.natural === 1;
  const threshold = options?.criticalThreshold ?? 20;
  const hit = attackHits(attack, targetAc, threshold);
  const critical = hit && (attack.natural >= threshold || criticalOnHit);

  const damageRoll = hit ? options?.damageRoll ?? rollAttackDamage(damage, critical, rng, options?.rerollWeaponDice) : null;

  return { attack, targetAc, hit, critical, criticalMiss, damage: damageRoll };
}

export function rollAttackDamage(damage: string, critical: boolean, rng: Rng = defaultRng, rerollLow = false): Roll {
  if (/^\d{1,3}$/.test(damage)) return fixedRoll(Number(damage));
  const parsed = parseDice(damage);
  if (!parsed) throw new Error(`Invalid damage expression "${damage}". Use NdM+L, e.g. 1d8+3.`);
  const diceCount = critical ? parsed.count * 2 : parsed.count;
  const roll = rollDice(diceCount, parsed.sides, parsed.modifier, rng);
  if (!rerollLow) return roll;
  const rolls = roll.rolls.map((face) => face <= 2 ? rollDie(parsed.sides, rng) : face);
  return { ...roll, rolls, total: rolls.reduce((sum, face) => sum + face, parsed.modifier) };
}

export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function proficiencyBonus(level: number): number {
  return 2 + Math.floor((Math.max(1, level) - 1) / 4);
}

export const categories = [
  'base_food',
  'dairy',
  'egg',
  'fish',
  'fruit',
  'grain',
  'ingredient',
  'legume',
  'meat',
  'nut_seed',
  'seafood',
  'vegetable',
] as const

export type Category = (typeof categories)[number]
export type FoodType = 'raw' | 'processed'

export interface Match {
  id: string
  name: string
  score: number
  /** Per-100 g values, captured in the diary when the meal is saved. */
  calories_100g?: number | null
  protein_100g?: number | null
  carbs_100g?: number | null
  fat_100g?: number | null
  createdDetails?: {
    aliases: string | null
    category: Category
    food_type: FoodType
  }
}

/**
 * Calories from the nutrients that give them: 4 kcal per gram of protein and carbs, 9 of fat.
 * Null until all three are known, since a missing one would make a food look lighter than it is.
 */
export function caloriesFrom(protein?: string, carbs?: string, fat?: string): number | null {
  if (!protein || !carbs || !fat) return null
  return Math.round((Number(protein) * 4 + Number(carbs) * 4 + Number(fat) * 9) * 10) / 10
}

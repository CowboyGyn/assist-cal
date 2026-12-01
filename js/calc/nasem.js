// Consumo de matéria seca (kg/dia) pela NASEM (2021), Nutrient Requirements of Dairy Cattle,
// 8ª edição, capítulos 2 e 12. Funções puras, usadas pelo Volumoso, Estoque de silagem e
// Capacidade de suporte.

export const LEITE_PADRAO_KG = 15;
export const ENERGIA_LEITE = 0.74; // Mcal/kg, leite com cerca de 4% de gordura
export const ECC_VACA = 3;
export const DEL_VACA = 150;
export const PESO_ADULTO_PADRAO = 500; // peso da vaca adulta quando não há vacas em lactação no rebanho
export const FDN_DIETA_SECA = 50; // dieta de cocho das vacas secas na seca (decisão do Weder)

// Equação 2-1, só com dados do animal, para vaca multípara (parity = 1), ECC 3 e 150 DEL.
export function consumoLactacaoKg(pesoKg, leiteKg) {
  const leiteEnergia = leiteKg * ENERGIA_LEITE;
  return (9.4 + 0.305 * leiteEnergia + 0.022 * pesoKg - 2.559 * ECC_VACA) * (1 - 0.348 * Math.exp(-0.053 * DEL_VACA));
}

// Equação 12-1, em % do peso vivo. A mais de 3 semanas do parto, a semana vale −3. O FDN da
// dieta fica entre 30 e 55%, a faixa em que a equação vale. Com 50% de FDN, 1,83% do peso.
export function consumoVacaSecaPct(fdnPct = FDN_DIETA_SECA) {
  const fdn = Math.min(55, Math.max(30, fdnPct));
  const semana = -3;
  return 1.47 - (0.365 - 0.0028 * fdn) * semana - 0.035 * semana ** 2;
}

// Equação 2-3, para novilhas em crescimento (validada de 58 a 588 kg), pelo peso adulto esperado.
// Recomendada pela NASEM quando o FDN da dieta não é conhecido.
export function consumoNovilhaKg(pesoKg, pesoAdultoKg = PESO_ADULTO_PADRAO) {
  return 0.022 * pesoAdultoKg * (1 - Math.exp(-1.54 * (pesoKg / pesoAdultoKg)));
}

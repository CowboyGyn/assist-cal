// Consumo de matéria seca (kg/dia) pela NASEM (2021), Nutrient Requirements of Dairy Cattle,
// 8ª edição, capítulos 2 e 12. Funções puras, usadas pelo Volumoso, Estoque de silagem e
// Capacidade de suporte.

export const LEITE_PADRAO_KG = 15;
export const ENERGIA_LEITE = 0.74; // Mcal/kg, leite com cerca de 4% de gordura
export const ECC_VACA = 3;
export const DEL_VACA = 150;
export const PESO_ADULTO_PADRAO = 500; // peso da vaca adulta quando não há vacas em lactação no rebanho
export const FDN_DIETA_SECA = 50; // dieta de cocho das vacas secas na seca (decisão do Weder)

// Equação 2-1 completa: energia do leite (ELl, Mcal/dia), ECC de 1 a 5, DEL e ordem de parto
// (parity = 0 na primípara e 1 na multípara).
export function consumoLactacaoNasemKg({ pesoKg, energiaLeiteMcal, ecc = ECC_VACA, del = DEL_VACA, primipara = false }) {
  const parto = primipara ? 0 : 1;
  return (3.7 + parto * 5.7 + 0.305 * energiaLeiteMcal + 0.022 * pesoKg + (-0.689 - 1.87 * parto) * ecc)
    * (1 - (0.212 + parto * 0.136) * Math.exp(-0.053 * del));
}

// Equação 2-1 para vaca multípara, ECC 3 e 150 DEL, com leite de 0,74 Mcal/kg.
export function consumoLactacaoKg(pesoKg, leiteKg) {
  return consumoLactacaoNasemKg({ pesoKg, energiaLeiteMcal: leiteKg * ENERGIA_LEITE });
}

// Equação 12-1, em % do peso vivo. semana = semanas até o parto, negativa; a mais de 3 semanas do
// parto, vale −3. O FDN da dieta fica entre 30 e 55%, a faixa em que a equação vale.
// Com 50% de FDN e semana −3, 1,83% do peso.
export function consumoVacaSecaPct(fdnPct = FDN_DIETA_SECA, semana = -3) {
  const fdn = Math.min(55, Math.max(30, fdnPct));
  const s = Math.min(0, Math.max(-3, semana));
  return 1.47 - (0.365 - 0.0028 * fdn) * s - 0.035 * s ** 2;
}

// Equação 2-3, para novilhas em crescimento (validada de 58 a 588 kg), pelo peso adulto esperado.
// Recomendada pela NASEM quando o FDN da dieta não é conhecido.
export function consumoNovilhaKg(pesoKg, pesoAdultoKg = PESO_ADULTO_PADRAO) {
  return 0.022 * pesoAdultoKg * (1 - Math.exp(-1.54 * (pesoKg / pesoAdultoKg)));
}

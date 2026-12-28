import { test } from "node:test";
import assert from "node:assert/strict";
import { combina, semAcento } from "../js/ui/procuralista.js";

test("semAcento tira acento e maiúscula", () => {
  assert.equal(semAcento("Pecuária de Leite"), "pecuaria de leite");
  assert.equal(semAcento(null), "");
});

test("combina por parte do nome, sem acento", () => {
  assert.ok(combina("2.01.01.04 Forragens", "forrag"));
  assert.ok(combina("2.01.01.04 Forragens", "2.01.01"));
  assert.ok(combina("2.01.03.01 Medicamentos", "MEDICA"));
  assert.ok(combina("Pecuária de Leite", "pecuaria"));
  assert.ok(!combina("2.01.01.04 Forragens", "sêmen"));
});

test("várias palavras: todas têm de aparecer, em qualquer ordem", () => {
  assert.ok(combina("2.01.01.02 Concentrado energético", "energ conc"));
  assert.ok(!combina("2.01.01.01 Concentrado protéico", "energ conc"));
});

test("busca vazia mostra tudo", () => {
  assert.ok(combina("qualquer coisa", ""));
  assert.ok(combina("qualquer coisa", "   "));
});

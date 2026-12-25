import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_UI_LOCALE, UI_LOCALE_STORAGE_KEY, normalizeUiLocale, contentLanguage } from '../lib/ui-locale.ts'
import { UI_ENGLISH } from '../lib/ui-dictionary.ts'

test('English is the only default, including unrecognized or absent preference values', () => {
  assert.equal(DEFAULT_UI_LOCALE, 'en')
  for (const value of [null, undefined, '', 'en-US', 'fr', 42, {}, 'pt', 'EN']) assert.equal(normalizeUiLocale(value), 'en')
})
test('Explicit locale choices survive serialization unchanged', () => {
  for (const locale of ['en','pt-BR']) assert.equal(normalizeUiLocale(JSON.parse(JSON.stringify(locale))), locale)
  assert.match(UI_LOCALE_STORAGE_KEY, /^archive-nova:ui-locale:v\d+$/)
})
test('Curated dictionary supplies nonempty English for every key', () => {
  for (const [portuguese, english] of Object.entries(UI_ENGLISH)) {
    assert.ok(portuguese.trim()); assert.ok(english.trim())
  }
  assert.ok(Object.keys(UI_ENGLISH).length >= 400)
})
test('Core route and account strings have English copy', () => {
  assert.equal(UI_ENGLISH['Entrar'], 'Sign in')
  assert.equal(UI_ENGLISH['Criar conta'], 'Create account')
  assert.equal(UI_ENGLISH['Explorar'], 'Explore')
  assert.equal(UI_ENGLISH['Escrever'], 'Write')
  assert.equal(UI_ENGLISH['Sua biblioteca mora na sua conta.'], 'Your library lives in your account.')
  assert.equal(UI_ENGLISH['O arquivo do seu jeito.'], 'The archive, your way.')
  assert.equal(UI_ENGLISH['Não foi possível entrar com esses dados. Confira o e-mail e a senha ou use a recuperação de conta.'], 'Could not sign in with these details. Check your email and password or use account recovery.')
})

test('Story language remains independent from UI preference and must be a valid locale', () => {
  assert.equal(contentLanguage('pt-BR'), 'pt-BR')
  assert.equal(contentLanguage('en-us'), 'en-US')
  assert.equal(contentLanguage('ja'), 'ja')
  assert.equal(contentLanguage('not a language'), undefined)
  assert.equal(contentLanguage(null), undefined)
})

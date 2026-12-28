import test from 'node:test'
import assert from 'node:assert/strict'
import { preferredLanguage } from '../src/locale'

test('only the first preferred language selects the UI language',()=>{
  for(const tag of ['zh','zh-Hans-CN','zh-TW','ZH-hant-HK']) {
    assert.equal(preferredLanguage([tag,'en-US'],'en-US'),'zh')
  }
  for(const tag of ['en','fr-FR','ja','de-DE']) {
    assert.equal(preferredLanguage([tag,'zh-CN'],'zh-CN'),'en')
  }
  assert.equal(preferredLanguage([],'zh-SG'),'zh')
  assert.equal(preferredLanguage([],'en-GB'),'en')
})

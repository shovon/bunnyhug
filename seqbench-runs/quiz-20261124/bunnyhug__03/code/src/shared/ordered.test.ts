import assert from 'node:assert/strict'
import { test } from 'node:test'
import { landInOrder } from './ordered.ts'

test('a slow reply never overwrites a newer one', async () => {
  const landed: string[] = []
  const send = landInOrder((value: string) => landed.push(value))

  let answerFirst: (value: string) => void = () => undefined
  let answerSecond: (value: string) => void = () => undefined
  send(new Promise((resolve) => (answerFirst = resolve)))
  send(new Promise((resolve) => (answerSecond = resolve)))

  answerSecond('newer')
  await new Promise((resolve) => setTimeout(resolve, 0))
  answerFirst('older')
  await new Promise((resolve) => setTimeout(resolve, 0))

  assert.deepEqual(landed, ['newer'])
})

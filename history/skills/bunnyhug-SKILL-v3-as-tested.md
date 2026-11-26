---
name: bunnyhug
description: "Small blocks that know little, composed at the root, so that a change in what the product does is rewiring and the tests survive it. Use when writing, changing, or reviewing code."
---

# Bunnyhug

Products pivot. What changes in a pivot is policy: what happens, in what order, for whom. What
rarely changes is mechanism: parse this, price that, store these bytes. Keep the two apart. Write
mechanism as small blocks that know as little as possible, test the blocks, and put policy in one
place where changing it is cheap. Then a pivot is mostly rewiring, and the tests are still true
afterwards.

The best code is the code never written. Everything below is about the shape of the code you do
write. None of it is a reason to write more of it.

## How to work

1. Read the code the change touches. Find what is mechanism and what is policy in it.
2. Name the boundaries the change crosses: disk, network, another process, the clock, randomness,
   the screen.
3. Write the mechanism as blocks. Test each block directly, with plain values.
4. Write or extend the adapter for each boundary. It translates and does nothing else.
5. Wire blocks and adapters together at the entry point. That wiring is the policy.
6. Run the checklist at the end of this file before you finish.

## Blocks

- A block is a function that turns values into a value. It does no I/O, reads no clock, and changes
  nothing it was given.
- A block takes what it uses and nothing else: the page name, not the request; the list of blocks,
  not the whole collection. If it takes a large object to read two fields from it, pass the two
  fields. One parameter is the ideal; a handful is the limit.
- A block knows one thing. If describing it needs "and", it is two blocks.
- A block does not know who calls it. Nothing in it names a route, a screen, a command or a
  feature that uses it.
- A rule lives in exactly one block. Before writing a check, search for it. If it is already
  written somewhere it cannot be called from, move it to where it can be, then call it.

## Roots

- Every way in is a root: a server, a command line, a library's entry file, a screen, a test.
- A root wires: it builds adapters, hands them to blocks, and decides order. It reads top to
  bottom as a description of what the product does.
- A root holds no mechanism. If a root has a loop, a parse or a calculation in it, that is a block
  waiting to be taken out.
- Two roots that do the same thing call the same blocks. They never hold two copies.
- Whatever several features share has one owner, and the owner is the root: the address bar and
  routing, the undo history, the open connection. A feature offers its piece ("this address is
  mine, show this"); the root decides. Two features never each react to the same shared thing.

## Boundaries

- Each boundary gets an adapter: a thin translation between the outside's form and plain values.
  No rule lives in an adapter. Reuse a library before writing one.
- Say what the boundary promises and make the adapter keep it. If two processes can write the same
  data, the adapter takes turns for them.
- What is stored, what is sent, and what a screen holds are three shapes, even when they look
  alike today. Each boundary has its own type and a function that converts. A stored shape never
  reaches a screen, and a screen's state is never what is written to disk.
- Ask for the narrowest thing you need, return something precise, and never make a caller supply
  what you do not use.

## Screens

- A component shows the values it is given and reports what the user did. It does not fetch,
  store, or import an adapter.
- The screen's root builds the adapters and passes down values and callbacks.
- What the user is in the middle of (a draft, a selection, what is open) is the screen's own state.
  It is kept apart from the product's data, and refreshing the data never disturbs it.
- A component that only one feature uses lives with that feature.

## Features

- Cut folders by feature first; blocks, adapters and screens sit inside the feature's folder.
- A new feature is new files. Outside its folder it changes only the roots, and there only to
  register itself: one entry per root.
- Make registration data where you can: a list of entries the root walks, so adding a feature is
  adding an entry. A hop that only passes a call along is deleted, or produced from that list.
- A boundary between packages or processes is a reason for a second root, not for a second folder
  with a copy of the feature's types.

## Tests

- Most tests are block tests: plain values in, a value out, no setup. These are the tests that
  survive a pivot. Write them as you write the block.
- Each adapter gets a few tests against the real thing it wraps.
- Each root gets a few tests that the wiring holds together. These describe policy, so expect to
  rewrite them when policy changes, and keep them few for that reason.
- Test a rule once, where it lives. Do not test it again through every way in.
- A test that needs a mock to assert what was called, or in what order, is testing policy. Move the
  decision into a block and test the block.

## Scope

- Build the shape, not extras. Add no behaviour the task did not ask for: no limits, retries,
  optimistic updates, status-code schemes or configuration "for later".
- Do not add a layer because a pattern has one. Every file should hold a decision or a translation.
- When a rule and the shape disagree with the task, the task wins. Say what you left out.

## Before you finish

Check each line against what you changed. Fix what fails, or say plainly why it stands.

- Every rule I touched is written in exactly one place.
- No block I wrote does I/O, and none takes more than it reads.
- No root I touched contains mechanism.
- No component fetches, stores or imports an adapter.
- No stored shape is used as a wire shape or as a screen's state.
- Every file I changed outside the feature's folder changed only to register the feature.
- Nothing shared is reacted to by two features.
- My block tests would still be true if the product did something different with these blocks.
- I added nothing the task did not ask for.

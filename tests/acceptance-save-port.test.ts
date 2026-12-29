import { describe, expect, it } from 'vitest';
import { validateSaveSnapshot } from '@pokeworld/core';
import { createAcceptanceSavePort } from '@pokeworld/application/acceptance';
import { testCommittedSnapshot } from './support/snapshots';
import { testSaveFacts } from './support/save-facts';
import { createMemorySaveService } from './support/memory-save-service';

function harness() {
  const facts = testSaveFacts();
  const memory = createMemorySaveService({
    validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
  });
  const port = createAcceptanceSavePort(memory.service);
  return { facts, memory, port };
}

describe('acceptance fault-injecting save port', () => {
  it('holds the next write at a named pre-commit barrier, then commits it', async () => {
    const { memory, port } = harness();
    const snapshot = testCommittedSnapshot();
    port.armBarrier('interrupt-before-commit');
    const pending = port.service.writeSnapshot('slot-1', snapshot);
    await expect(port.waitForBarrier()).resolves.toBe(
      'interrupt-before-commit',
    );
    // The barrier is before the real service, so nothing has committed yet.
    expect(memory.stored.size).toBe(0);
    port.releaseBarrier();
    await expect(pending).resolves.toMatchObject({ ok: true });
    expect(memory.stored.get('slot-1')).toHaveLength(1);
  });

  it('fails writes with the injected production failure reason until cleared', async () => {
    const { memory, port } = harness();
    const snapshot = testCommittedSnapshot();
    port.setWriteFailure('quota');
    await expect(port.service.writeSnapshot('slot-1', snapshot)).resolves.toEqual(
      {
        ok: false,
        slotId: 'slot-1',
        reason: 'quota',
        message: 'Acceptance fault injected: quota.',
      },
    );
    expect(memory.stored.size).toBe(0);

    port.setWriteFailure('aborted');
    const aborted = await port.service.writeSnapshot('slot-1', snapshot);
    expect(aborted).toMatchObject({ ok: false, reason: 'aborted' });
    expect(memory.stored.size).toBe(0);

    port.setWriteFailure(null);
    await expect(port.service.writeSnapshot('slot-1', snapshot)).resolves.toMatchObject(
      { ok: true },
    );
    expect(memory.stored.get('slot-1')).toHaveLength(1);
  });

  it('applies the same barrier and fault to import writes', async () => {
    const { memory, port } = harness();
    const snapshot = testCommittedSnapshot();
    port.armBarrier('import-before-commit');
    const pending = port.service.importSnapshot('slot-2', snapshot);
    await expect(port.waitForBarrier()).resolves.toBe('import-before-commit');
    expect(memory.stored.size).toBe(0);
    port.releaseBarrier();
    await expect(pending).resolves.toMatchObject({ ok: true });
    expect(memory.stored.get('slot-2')).toHaveLength(1);

    port.setWriteFailure('aborted');
    await expect(
      port.service.importSnapshot('slot-3', snapshot),
    ).resolves.toMatchObject({ ok: false, reason: 'aborted' });
    expect(memory.stored.has('slot-3')).toBe(false);
  });

  it('delegates every non-write save operation to the real service', async () => {
    const { memory, port } = harness();
    const snapshot = testCommittedSnapshot();
    await port.service.writeSnapshot('slot-1', snapshot);
    expect(memory.stored.get('slot-1')).toHaveLength(1);
    const read = await port.service.readSlot('slot-1');
    expect(read.outcome).toBe('loaded');
    const slots = await port.service.listSlots();
    expect(slots.find((slot) => slot.slotId === 'slot-1')?.state).toBe(
      'available',
    );
    const exported = await port.service.exportSlot('slot-1');
    expect(exported?.snapshot).toMatchObject({ checksum: snapshot.checksum });
    await port.service.deleteSlot('slot-1');
    expect(memory.stored.size).toBe(0);
  });

  it('refuses a wait or a second arm while no barrier is armed or one is held', async () => {
    const { port } = harness();
    await expect(port.waitForBarrier()).rejects.toThrow();
    port.armBarrier('one');
    expect(() => port.armBarrier('two')).toThrow();
    port.releaseBarrier();
    port.releaseBarrier();
  });
});

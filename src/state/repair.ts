// src/state/repair.ts
import { measure, solveCircuit } from '../simulation/engine.js';
import type { FaultId } from '../simulation/types.js';
import type { CircuitReading, RepairSummary } from './gameState.js';

function readCircuit(fault: FaultId): CircuitReading {
  return {
    lamp: measure(fault, 'TP4', 'TP5'),
    currentMilliamps: Math.round(solveCircuit(fault).currentA * 100000) / 100,
  };
}

/** Move the circuit from the faulted state to the healthy state, with simulator-derived readings. */
export function computeRepair(fault: FaultId): RepairSummary {
  return {
    repairedFault: fault,
    circuitAfter: 'fault-free',
    before: readCircuit(fault),
    after: readCircuit('fault-free'),
    restoredNodes: {
      TP1: measure('fault-free', 'TP1', 'TP6'),
      TP2: measure('fault-free', 'TP2', 'TP6'),
      TP3: measure('fault-free', 'TP3', 'TP6'),
      TP4: measure('fault-free', 'TP4', 'TP6'),
      TP5: measure('fault-free', 'TP5', 'TP6'),
    },
  };
}

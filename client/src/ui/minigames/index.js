import { PipesGame, WiresGame, WeldGame, PressureGame, UnclogGame } from './PipeTasks.jsx';
import { FilterGame, SampleFillGame, SampleAnalyzeGame, PowerDivertGame, PowerAcceptGame, CalibrateGame, RatsGame, AlgaeGame, InspectGame } from './PlantTasks.jsx';
import { FixLightsGame, FixCommsGame, FixFloodGame, FixGasGame } from './FixGames.jsx';

export const MINIGAMES = {
  pipes: PipesGame,
  wires: WiresGame,
  weld: WeldGame,
  pressure: PressureGame,
  unclog: UnclogGame,
  filter: FilterGame,
  sampleFill: SampleFillGame,
  sampleAnalyze: SampleAnalyzeGame,
  powerDivert: PowerDivertGame,
  powerAccept: PowerAcceptGame,
  calibrate: CalibrateGame,
  rats: RatsGame,
  algae: AlgaeGame,
  inspect: InspectGame,
  fixLights: FixLightsGame,
  fixComms: FixCommsGame,
  fixFlood: FixFloodGame,
  fixGas: FixGasGame,
};

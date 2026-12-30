// O que o palco diz às barras flutuantes, sem as obrigar a segui-lo: só muda quando a resposta muda.
import { create } from 'zustand';
/** Lado do palco onde uma barra flutuante não tapa a peça escolhida. */
export const useStageInfo = create<{ side: 'top' | 'bottom' }>()(() => ({ side: 'bottom' }));
export const setBarSide = (side: 'top' | 'bottom') => { if (useStageInfo.getState().side !== side) useStageInfo.setState({ side }); };

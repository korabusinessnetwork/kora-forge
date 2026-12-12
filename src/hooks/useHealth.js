import { useQuery } from '@tanstack/react-query';
import { obterHealth } from '../services/health.js';

export function useHealth() {
  // Repergunta a cada 30s: o indicador do topo diz se a API local caiu sem esperar a próxima ação falhar.
  return useQuery({ queryKey: ['health'], queryFn: obterHealth, refetchInterval: 30000 });
}

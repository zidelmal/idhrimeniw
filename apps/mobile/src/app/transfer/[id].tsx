import { useLocalSearchParams } from 'expo-router';

import { TransferForm } from '@/components/transfer-form';

export default function TransferRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TransferForm id={id} />;
}

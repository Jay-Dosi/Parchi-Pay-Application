import type { NavigatorScreenParams } from '@react-navigation/native';

export type AajStackParamList = {
  AajMain: undefined;
  Slip: { settlementId: string };
};

export type HisaabStackParamList = {
  HisaabMain: undefined;
  SelfTest: undefined;
};

export type VerifyStackParamList = {
  VerifyMain: { slip?: string; slipNo?: string; code?: string } | undefined;
};

export type RootTabParamList = {
  AajTab: NavigatorScreenParams<AajStackParamList>;
  KhataTab: { farmerId?: string } | undefined;
  DarTab: undefined;
  VerifyTab: NavigatorScreenParams<VerifyStackParamList>;
  HisaabTab: NavigatorScreenParams<HisaabStackParamList>;
};

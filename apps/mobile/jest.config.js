module.exports = {
  preset: 'jest-expo',
  testMatch: ['**/__tests__/components/**/*.test.tsx'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@parchi/core|@noble/.*|react-native-svg|react-native-qrcode-svg)',
  ],
  moduleNameMapper: {
    '^@parchi/core$': '<rootDir>/../../packages/core/src/index.ts',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
};

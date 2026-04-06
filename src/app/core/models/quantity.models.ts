export type QuantityType = 'length' | 'weight' | 'temperature' | 'volume';
export type ActionType = 'comparison' | 'conversion' | 'arithmetic';
export type ArithmeticOp = '+' | '-' | '*' | '/';

export type MeasurementType = 'LengthUnit' | 'WeightUnit' | 'TemperatureUnit' | 'VolumeUnit';

export interface QuantityDTO {
  value: number;
  unit: string;
  measurementType: MeasurementType;
}

export interface QuantityInputDTO {
  thisQuantityDTO: QuantityDTO;
  thatQuantityDTO: QuantityDTO;
  targetQuantityDTO?: QuantityDTO;
}

export interface QuantityMeasurementDTO {
  resultString?: string;
  resultValue?: number;
  resultUnit?: string;
  isError?: boolean;
  error?: boolean;
  errorMessage?: string;
}

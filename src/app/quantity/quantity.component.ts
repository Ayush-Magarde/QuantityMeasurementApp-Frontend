import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize } from 'rxjs';
import {
  MeasurementType,
  QuantityDTO,
  QuantityInputDTO,
  QuantityMeasurementDTO,
} from '../core/models/quantity.models';
import { QuantityService } from '../core/services/quantity.service';
import { NavbarComponent } from '../shared/navbar/navbar.component';

type ActionType = 'comparison' | 'conversion' | 'arithmetic';
type ArithmeticOp = '+' | '-' | '/';

interface TypeConfig {
  label: string;
  icon: string;
  measurementType: MeasurementType;
  units: string[];
}

const TYPE_CONFIGS: TypeConfig[] = [
  {
    label: 'Length',
    icon: '📏',
    measurementType: 'LengthUnit',
    units: ['FEET', 'INCHES', 'YARDS', 'CENTIMETERS'],
  },
  {
    label: 'Weight',
    icon: '⚖️',
    measurementType: 'WeightUnit',
    units: ['GRAM', 'KILOGRAM', 'POUND'],
  },
  {
    label: 'Temperature',
    icon: '🌡️',
    measurementType: 'TemperatureUnit',
    units: ['CELSIUS', 'FAHRENHEIT', 'KELVIN'],
  },
  {
    label: 'Volume',
    icon: '🧴',
    measurementType: 'VolumeUnit',
    units: ['LITRE', 'MILLILITRE', 'GALLON'],
  },
];

@Component({
  selector: 'app-quantity',
  standalone: true,
  imports: [CommonModule, FormsModule, NavbarComponent],
  templateUrl: './quantity.component.html',
  styleUrl: './quantity.component.css',
})
export class QuantityComponent implements OnInit {
  typeConfigs = TYPE_CONFIGS;
  actions: ActionType[] = ['comparison', 'conversion', 'arithmetic'];
  ops: { symbol: string; value: ArithmeticOp }[] = [
    { symbol: '+', value: '+' },
    { symbol: '-', value: '-' },
    { symbol: '/', value: '/' },
  ];

  selectedConfig: TypeConfig = TYPE_CONFIGS[0];
  selectedAction: ActionType = 'comparison';
  selectedOp: ArithmeticOp = '+';

  val1 = 1;
  val2 = 1;
  unit1 = 'FEET';
  unit2 = 'INCHES';

  resultText = '';
  loading = false;
  errorMsg = '';

  constructor(
    private readonly quantityService: QuantityService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.resetUnits();
  }

  setType(config: TypeConfig): void {
    this.selectedConfig = config;
    this.resetUnits();
    this.resultText = '';
    this.errorMsg = '';
  }

  setAction(action: ActionType): void {
    this.selectedAction = action;
    this.resultText = '';
    this.errorMsg = '';
    if (action === 'conversion') {
      // In conversion mode, the "To" value is treated as an output.
      this.val2 = 0;
    }
  }

  setOp(op: ArithmeticOp): void {
    this.selectedOp = op;
  }

  resetUnits(): void {
    this.unit1 = this.selectedConfig.units[0];
    this.unit2 = this.selectedConfig.units[1] || this.selectedConfig.units[0];
  }

  isArithmetic(): boolean {
    return this.selectedAction === 'arithmetic';
  }

  isConversion(): boolean {
    return this.selectedAction === 'conversion';
  }

  calculate(): void {
    if (
      this.selectedConfig.measurementType === 'TemperatureUnit' &&
      this.selectedAction === 'arithmetic'
    ) {
      this.errorMsg = 'Cannot perform arithmetic operation on temperature';
      return;
    }
    this.loading = true;
    this.resultText = '';
    this.errorMsg = '';
    const requestedTargetUnit = this.unit2;

    try {
      const sourceQuantity: QuantityDTO = {
        value: this.val1,
        unit: this.unit1,
        measurementType: this.selectedConfig.measurementType,
      };

      const operandOrTargetQuantity: QuantityDTO = {
        value: this.selectedAction === 'conversion' ? this.val1 : this.val2,
        unit: this.unit2,
        measurementType: this.selectedConfig.measurementType,
      };

      const input: QuantityInputDTO = {
        thisQuantityDTO: sourceQuantity,
        thatQuantityDTO: operandOrTargetQuantity,
      };

      let call: Observable<QuantityMeasurementDTO>;

      if (this.selectedAction === 'comparison') {
        call = this.quantityService.compare(input);
      } else if (this.selectedAction === 'conversion') {
        call = this.quantityService.convert(input);
      } else if (this.selectedOp === '+') {
        call = this.quantityService.add(input);
      } else if (this.selectedOp === '-') {
        call = this.quantityService.subtract(input);
      } else {
        call = this.quantityService.divide(input);
      }

      call.pipe(finalize(() => {
        this.loading = false;
        this.cdr.detectChanges();
      })).subscribe({
        next: (res) => {
          if (res.error || res.isError) {
            this.errorMsg =
              this.normalizeBackendMessage(res.errorMessage) ||
              'Calculation failed';
            return;
          }

          if (this.selectedAction === 'comparison') {
            const comparisonResult = this.resolveComparisonResult(res);
            if (comparisonResult !== null) {
              this.resultText = comparisonResult ? 'true' : 'false';
              return;
            }
          }

          if (
            this.selectedAction === 'conversion' &&
            res.resultValue != null
          ) {
            // Show conversion output directly in the "To" numeric field.
            this.val2 = res.resultValue;
            this.unit2 = requestedTargetUnit;
          }

          const resultString = this.normalizeBackendMessage(res.resultString);
          if (resultString) {
            this.resultText = resultString;
            return;
          }

          if (res.resultValue != null) {
            const resultUnit =
              this.selectedAction === 'conversion'
                ? requestedTargetUnit
                : res.resultUnit;

            if (resultUnit) {
              this.resultText = `${res.resultValue} ${resultUnit}`;
              return;
            }
          }

          if (res.resultUnit) {
            this.resultText = `${res.resultValue ?? ''} ${res.resultUnit}`.trim();
          } else {
            this.resultText = res.resultString ?? 'Calculation completed.';
          }
        },
        error: (err: unknown) => {
          this.errorMsg = this.extractErrorMessage(
            err,
            'Calculation failed. Check your inputs.',
          );
        },
      });
    } catch (err) {
      this.loading = false;
      this.errorMsg = this.extractErrorMessage(
        err,
        'Calculation failed before the request was sent.',
      );
      this.cdr.detectChanges();
    }
  }

  private extractErrorMessage(err: unknown, fallback: string): string {
    if (err && typeof err === 'object' && 'name' in err) {
      const errorName = (err as { name?: unknown }).name;
      if (errorName === 'TimeoutError') {
        return 'Calculation request timed out. Check that the Quantity backend is running on port 8081.';
      }
    }

    if (!err || typeof err !== 'object') {
      return fallback;
    }

    const status = (err as { status?: unknown }).status;
    const statusMessage = this.mapStatusToMessage(status);
    if (statusMessage) {
      return statusMessage;
    }

    if (!('error' in err)) {
      return fallback;
    }

    const apiError = (err as { error?: unknown }).error;
    const apiErrorString = this.normalizeBackendMessage(apiError);
    if (apiErrorString) {
      return apiErrorString;
    }

    if (apiError && typeof apiError === 'object' && 'message' in apiError) {
      const message = (apiError as { message?: unknown }).message;
      const normalizedMessage = this.normalizeBackendMessage(message);
      if (normalizedMessage) {
        return normalizedMessage;
      }
    }

    if (apiError && typeof apiError === 'object' && 'error' in apiError) {
      const error = (apiError as { error?: unknown }).error;
      const normalizedError = this.normalizeBackendMessage(error);
      if (normalizedError) {
        return normalizedError;
      }
    }

    if (apiError && typeof apiError === 'object' && 'status' in apiError) {
      const nestedStatus = (apiError as { status?: unknown }).status;
      const nestedStatusMessage = this.mapStatusToMessage(nestedStatus);
      if (nestedStatusMessage) {
        return nestedStatusMessage;
      }
    }

    return fallback;
  }

  private mapStatusToMessage(status: unknown): string {
    if (status === 0) {
      return 'Backend is unreachable. Check that the Quantity backend is running on port 8081.';
    }
    if (status === 401) {
      return 'Unauthorized (401). Session expired or token is invalid. Please log in again.';
    }
    if (status === 403) {
      return 'Forbidden (403). This account does not have access to quantity operations. Use ROLE_USER or ROLE_ADMIN.';
    }
    if (status === 400) {
      return 'Bad request (400). Please verify selected units and values.';
    }
    if (status === 404) {
      return 'Quantity endpoint not found (404). Check the frontend proxy or backend base URL.';
    }
    return '';
  }

  private normalizeBackendMessage(value: unknown): string {
    if (typeof value !== 'string') {
      return '';
    }
    const message = value.trim();
    if (!message) {
      return '';
    }
    if (message.toLowerCase() === 'no message available') {
      return '';
    }
    if (message.toLowerCase() === 'null') {
      return '';
    }
    return message;
  }

  private resolveComparisonResult(res: QuantityMeasurementDTO): boolean | null {
    const normalizedResult = this.normalizeBackendMessage(res.resultString).toLowerCase();
    if (normalizedResult === 'true') {
      return true;
    }
    if (normalizedResult === 'false') {
      return false;
    }

    if (typeof res.resultValue === 'number') {
      return res.resultValue === 1;
    }

    return null;
  }
}

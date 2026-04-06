import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, delay, of, throwError, timeout } from 'rxjs';
import { buildApiCandidates, shouldRetryWithFallback } from '../config/api-url';
import { USE_MOCK_API } from '../config/api-mode';
import { QuantityInputDTO, QuantityMeasurementDTO } from '../models/quantity.models';

@Injectable({ providedIn: 'root' })
export class QuantityService {
  private readonly API = '/api/v1/quantities';
  private readonly REQUEST_TIMEOUT_MS = 15000;

  constructor(private readonly http: HttpClient) {}

  compare(input: QuantityInputDTO): Observable<QuantityMeasurementDTO> {
    if (USE_MOCK_API) {
      return of(this.mockResult('Compare', input)).pipe(delay(450));
    }
    return this.post(`${this.API}/compare`, input);
  }

  convert(input: QuantityInputDTO): Observable<QuantityMeasurementDTO> {
    if (USE_MOCK_API) {
      return of(this.mockResult('Convert', input)).pipe(delay(450));
    }
    return this.post(`${this.API}/convert`, input);
  }

  add(input: QuantityInputDTO): Observable<QuantityMeasurementDTO> {
    if (USE_MOCK_API) {
      return of(this.mockResult('Add', input)).pipe(delay(450));
    }
    return this.post(`${this.API}/add`, input);
  }

  subtract(input: QuantityInputDTO): Observable<QuantityMeasurementDTO> {
    if (USE_MOCK_API) {
      return of(this.mockResult('Subtract', input)).pipe(delay(450));
    }
    return this.post(`${this.API}/subtract`, input);
  }

  divide(input: QuantityInputDTO): Observable<QuantityMeasurementDTO> {
    if (USE_MOCK_API) {
      return of(this.mockResult('Divide', input)).pipe(delay(450));
    }
    return this.post(`${this.API}/divide`, input);
  }

  private post(path: string, body: QuantityInputDTO): Observable<QuantityMeasurementDTO> {
    const [primaryUrl, fallbackUrl] = buildApiCandidates(path);

    return this.http.post<QuantityMeasurementDTO>(primaryUrl, body).pipe(
      timeout(this.REQUEST_TIMEOUT_MS),
      catchError((error) => {
        if (!fallbackUrl || !shouldRetryWithFallback(error)) {
          return throwError(() => error);
        }

        return this.http.post<QuantityMeasurementDTO>(fallbackUrl, body).pipe(
          timeout(this.REQUEST_TIMEOUT_MS),
        );
      }),
    );
  }

  private mockResult(op: string, input: QuantityInputDTO): QuantityMeasurementDTO {
    const { thisQuantityDTO, thatQuantityDTO, targetQuantityDTO } = input;
    let line = `[Mock ${op}] ${thisQuantityDTO.value} ${thisQuantityDTO.unit}`;
    if (thatQuantityDTO) {
      line += ` and ${thatQuantityDTO.value} ${thatQuantityDTO.unit}`;
    }
    if (targetQuantityDTO?.unit) {
      line += ` to ${targetQuantityDTO.unit}`;
    }
    return {
      resultString: `${line} (UI-only mock - no backend)`,
      isError: false,
    };
  }
}

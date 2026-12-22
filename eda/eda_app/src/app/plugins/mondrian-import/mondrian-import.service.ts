import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '@eda/services/api/api.service';

export interface MondrianImportRequest {
  xml: string;
  connection: any;
  name?: string;
  description?: string;
  hideUnmapped?: boolean;
  allowCache?: boolean;
  /** ask (default): the API answers 409 when a model with the same name exists; overwrite: overwrites it */
  onConflict?: 'ask' | 'overwrite';
}

/** API of the Mondrian import plugin (API feature plugin mounted on /mondrian). */
@Injectable({ providedIn: 'root' })
export class MondrianImportService extends ApiService {
  private route = '/mondrian';

  /** Creates a new datasource translating a Pentaho Mondrian 3.x schema with the given database connection. */
  importSchema(body: MondrianImportRequest): Observable<any> {
    return this.post(`${this.route}/import`, body);
  }
}

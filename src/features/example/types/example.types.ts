export type ExampleStatus = 'active' | 'archived';

export type ExampleFilter = 'all' | ExampleStatus;

export interface ExampleItem {
  id: string;
  title: string;
  description: string;
  status: ExampleStatus;
}

export interface ExampleListResult {
  items: ExampleItem[];
  source: 'api' | 'fallback';
}

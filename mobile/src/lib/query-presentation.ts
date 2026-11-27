export interface QueryPresentationInput {
  isPending: boolean;
  isError: boolean;
  isRefetchError: boolean;
  hasData: boolean;
}

export interface QueryPresentation {
  showLoading: boolean;
  showBlockingError: boolean;
  showContent: boolean;
  showRefreshWarning: boolean;
}

export function queryPresentation(input: QueryPresentationInput): QueryPresentation {
  const showLoading = input.isPending && !input.hasData;
  const showBlockingError = input.isError && !input.hasData;
  return {
    showLoading,
    showBlockingError,
    showContent: input.hasData && !showLoading,
    showRefreshWarning: input.hasData && input.isRefetchError,
  };
}

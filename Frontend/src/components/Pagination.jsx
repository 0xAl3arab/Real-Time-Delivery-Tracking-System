export default function Pagination({ page, totalPages, onPageChange }) {
  return (
    <div className="pagination-bar no-print">
      <span className="pagination-info">
        Page {page} of {totalPages}
      </span>
      <div className="row-actions">
        <button
          type="button"
          className="btn-sm btn-outline"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="btn-sm btn-outline"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

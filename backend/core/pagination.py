from rest_framework.pagination import PageNumberPagination


class StandardPageNumberPagination(PageNumberPagination):
    """Default pagination with configurable page_size up to 200."""

    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 200


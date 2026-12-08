from rest_framework.pagination import PageNumberPagination


class StandardPagination(PageNumberPagination):
    """?page=2&page_size=25. Default 50 per page, never more than 100."""

    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 100

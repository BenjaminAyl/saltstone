import pytest

from card_pool import build_pool


@pytest.fixture(scope="session")
def pool():
    return build_pool()

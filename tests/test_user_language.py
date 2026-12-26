"""Frontend language codes must match the existing bot's supported languages."""
import pytest
from pydantic import ValidationError

from users.schemas import UserUpdate


@pytest.mark.parametrize("code", ["uz", "uz_cyrl", "ru"])
def test_language_supported_by_bot(code):
    assert UserUpdate(language=code).model_dump(exclude_unset=True) == {"language": code}


@pytest.mark.parametrize("code", ["en", "UZ", "invalid"])
def test_unsupported_language_rejected(code):
    with pytest.raises(ValidationError):
        UserUpdate(language=code)

"""One pending batch. Only the reader thread advances or closes the iterator."""
from concurrent.futures import ThreadPoolExecutor

def prefetch(source):
    items=iter(source)
    stop=object()
    with ThreadPoolExecutor(max_workers=1,thread_name_prefix='read-ahead') as reader:
        future=reader.submit(next,items,stop)
        try:
            while True:
                value=future.result()
                if value is stop:return
                future=reader.submit(next,items,stop)
                yield value
        finally:
            future.cancel()
            if hasattr(items,'close'):
                reader.submit(items.close).result()
